const express = require('express');
const router = express.Router();
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');
const {
  SMTP_PRESETS,
  getSmtpConfig,
  updateSmtpConfig,
  maskPassword,
  testSmtpConnection,
  sendReportEmail,
  getEmailLogs,
  buildEmailHtml,
  buildEmailText,
} = require('../email-service');

// Admin middleware
function adminMiddleware(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '需要管理员权限' });
  }
  next();
}

// ==========================================
// SMTP Config Endpoints (admin only)
// ==========================================

// GET /api/admin/smtp/config
router.get('/config', authMiddleware, adminMiddleware, (req, res) => {
  try {
    const config = getSmtpConfig();
    const passwordMasked = maskPassword(config.smtp_password);
    res.json({
      success: true,
      data: {
        smtp_provider: config.smtp_provider,
        smtp_host: config.smtp_host,
        smtp_port: config.smtp_port,
        smtp_secure: config.smtp_secure,
        smtp_user: config.smtp_user,
        smtp_password_set: !!config.smtp_password,
        smtp_password_masked: passwordMasked,
        smtp_from_name: config.smtp_from_name,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admin/smtp/config
router.put('/config', authMiddleware, adminMiddleware, (req, res) => {
  try {
    const updates = { ...req.body };
    // Don't update password if it's masked/empty
    if (!updates.smtp_password || updates.smtp_password.includes('****')) {
      delete updates.smtp_password;
    }
    updateSmtpConfig(updates, req.user.id);
    res.json({ success: true, data: { message: 'SMTP 配置已保存' } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/smtp/test-connection
router.post('/test-connection', authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const config = getSmtpConfig();
    // Allow overriding with request body for testing before save
    const testConfig = {
      ...config,
      ...(req.body.smtp_host ? { smtp_host: req.body.smtp_host } : {}),
      ...(req.body.smtp_port ? { smtp_port: parseInt(req.body.smtp_port) } : {}),
      ...(req.body.smtp_secure ? { smtp_secure: req.body.smtp_secure === 'true' || req.body.smtp_secure === true } : {}),
      ...(req.body.smtp_user ? { smtp_user: req.body.smtp_user } : {}),
      ...(req.body.smtp_password && !req.body.smtp_password.includes('****') ? { smtp_password: req.body.smtp_password } : {}),
    };
    const result = await testSmtpConnection(testConfig);
    res.json({ success: result.success, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/admin/smtp/presets
router.get('/presets', authMiddleware, adminMiddleware, (req, res) => {
  res.json({ success: true, data: SMTP_PRESETS });
});

// ==========================================
// Email Send Endpoints (auth required)
// ==========================================

// POST /api/reports/:id/send-email  (mounted at /api/reports)
router.post('/:id/send-email', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { recipients, subject, custom_note, include_charts } = req.body;

    if (!recipients || !Array.isArray(recipients) || recipients.length === 0) {
      return res.status(400).json({ success: false, error: '收件人不能为空' });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const invalidEmails = recipients.filter(r => !emailRegex.test(r));
    if (invalidEmails.length > 0) {
      return res.status(400).json({ success: false, error: `邮箱格式无效：${invalidEmails.join(', ')}` });
    }

    const result = await sendReportEmail(
      parseInt(id),
      req.user.id,
      recipients,
      subject,
      custom_note,
      include_charts !== false
    );

    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/reports/:id/email-logs  (mounted at /api/reports)
router.get('/:id/email-logs', authMiddleware, (req, res) => {
  try {
    const logs = getEmailLogs(parseInt(req.params.id));
    res.json({ success: true, data: logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/reports/:id/email-preview - Preview email HTML without sending  (mounted at /api/reports)
router.post('/:id/email-preview', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { custom_note, include_charts } = req.body;

    const report = db.prepare(`
      SELECT r.*, i.name as iteration_name, i.version as iteration_version,
             i.start_date, i.end_date
      FROM reports r
      LEFT JOIN iterations i ON r.iteration_id = i.id
      WHERE r.id = ?
    `).get(parseInt(id));

    if (!report) {
      return res.status(404).json({ success: false, error: '报告不存在' });
    }

    const stats = db.prepare(`
      SELECT COUNT(*) as total_cases,
        SUM(CASE WHEN execution_status = 'passed' THEN 1 ELSE 0 END) as passed,
        SUM(CASE WHEN execution_status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN execution_status = 'blocked' THEN 1 ELSE 0 END) as blocked,
        SUM(CASE WHEN execution_status = 'skipped' THEN 1 ELSE 0 END) as skipped,
        SUM(CASE WHEN execution_status = 'not_executed' THEN 1 ELSE 0 END) as not_executed
      FROM iteration_cases WHERE iteration_id = ?
    `).get(report.iteration_id);

    const bugStats = db.prepare(`
      SELECT COUNT(*) as total_bugs,
        SUM(CASE WHEN severity = 'fatal' THEN 1 ELSE 0 END) as fatal,
        SUM(CASE WHEN severity = 'severe' THEN 1 ELSE 0 END) as severe,
        SUM(CASE WHEN severity = 'normal' THEN 1 ELSE 0 END) as normal,
        SUM(CASE WHEN severity = 'tip' THEN 1 ELSE 0 END) as tip,
        SUM(CASE WHEN status NOT IN ('closed') THEN 1 ELSE 0 END) as open_bugs,
        SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed_bugs
      FROM bugs WHERE iteration_id = ?
    `).get(report.iteration_id);

    const passRate = stats.total_cases > 0
      ? ((stats.passed / stats.total_cases) * 100).toFixed(1)
      : '0.0';

    const emailData = {
      iterationName: report.iteration_name || '未知迭代',
      iterationVersion: report.iteration_version || '',
      startDate: report.start_date || '-',
      endDate: report.end_date || '-',
      totalCases: stats.total_cases || 0,
      passed: stats.passed || 0,
      failed: stats.failed || 0,
      blocked: stats.blocked || 0,
      skipped: stats.skipped || 0,
      notExecuted: stats.not_executed || 0,
      passRate,
      totalBugs: bugStats.total_bugs || 0,
      fatal: bugStats.fatal || 0,
      severe: bugStats.severe || 0,
      normal: bugStats.normal || 0,
      tip: bugStats.tip || 0,
      openBugs: bugStats.open_bugs || 0,
      closedBugs: bugStats.closed_bugs || 0,
      conclusion: report.conclusion || '',
      customNote: custom_note || '',
      reportLink: '',
    };

    const html = include_charts !== false ? buildEmailHtml(emailData) : '';
    const text = buildEmailText(emailData);

    res.json({ success: true, data: { html, text, subject: `[迭代测试报告] ${emailData.iterationName}${emailData.iterationVersion ? ' - ' + emailData.iterationVersion : ''}` } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
