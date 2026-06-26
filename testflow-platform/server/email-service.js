const nodemailer = require('nodemailer');
const db = require('./db');

// SMTP provider presets
const SMTP_PRESETS = {
  qq: { host: 'smtp.qq.com', port: 465, secure: true, label: 'QQ邮箱', hint: 'QQ邮箱需使用授权码而非登录密码，请在QQ邮箱设置中生成授权码' },
  163: { host: 'smtp.163.com', port: 465, secure: true, label: '163邮箱', hint: '网易邮箱，需在邮箱设置中开启SMTP服务' },
  gmail: { host: 'smtp.gmail.com', port: 465, secure: true, label: 'Gmail', hint: 'Gmail需使用App Password，请在Google账户设置中生成' },
  outlook: { host: 'smtp.office365.com', port: 587, secure: false, label: 'Outlook/Hotmail', hint: '微软邮箱，使用STARTTLS加密' },
  custom: { host: '', port: 465, secure: true, label: '自定义', hint: '' },
};

// Get SMTP config from ai_config table
function getSmtpConfig() {
  const keys = ['smtp_provider', 'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_password', 'smtp_from_name'];
  const config = {};
  keys.forEach(key => {
    const row = db.prepare('SELECT config_value, encrypted FROM ai_config WHERE config_key = ?').get(key);
    if (row) {
      config[key] = row.config_value;
    }
  });
  // Defaults
  return {
    smtp_provider: config.smtp_provider || 'qq',
    smtp_host: config.smtp_host || SMTP_PRESETS.qq.host,
    smtp_port: parseInt(config.smtp_port) || 465,
    smtp_secure: config.smtp_secure === 'true' || config.smtp_secure === '1' || true,
    smtp_user: config.smtp_user || '',
    smtp_password: config.smtp_password || '',
    smtp_from_name: config.smtp_from_name || 'TestFlow 测试平台',
  };
}

// Update SMTP config
function updateSmtpConfig(updates, userId) {
  const validKeys = ['smtp_provider', 'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_password', 'smtp_from_name'];
  const insertConfig = db.prepare('INSERT OR REPLACE INTO ai_config (config_key, config_value, encrypted, description, updated_by) VALUES (?, ?, ?, ?, ?)');
  
  for (const [key, value] of Object.entries(updates)) {
    if (validKeys.includes(key)) {
      const encrypted = (key === 'smtp_password') ? 1 : 0;
      const descriptions = {
        smtp_provider: 'SMTP提供商',
        smtp_host: 'SMTP服务器地址',
        smtp_port: 'SMTP端口',
        smtp_secure: '是否SSL/TLS',
        smtp_user: '发件邮箱',
        smtp_password: '发件密码/授权码',
        smtp_from_name: '发件人名称',
      };
      insertConfig.run(key, String(value), encrypted, descriptions[key] || '', userId);
    }
  }
  db.save();
}

// Mask password for display
function maskPassword(password) {
  if (!password) return '';
  if (password.length > 8) return password.slice(0, 4) + '****' + password.slice(-4);
  if (password.length > 0) return '****';
  return '';
}

// Create nodemailer transporter
function createTransporter(smtpConfig) {
  return nodemailer.createTransport({
    host: smtpConfig.smtp_host,
    port: smtpConfig.smtp_port,
    secure: smtpConfig.smtp_secure,
    auth: {
      user: smtpConfig.smtp_user,
      pass: smtpConfig.smtp_password,
    },
  });
}

// Test SMTP connection
async function testSmtpConnection(smtpConfig) {
  try {
    const transporter = createTransporter(smtpConfig);
    await transporter.verify();
    transporter.close();
    return { success: true, message: 'SMTP 连接成功' };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// Build HTML email template (inline CSS, compatible with Outlook/Gmail/QQ mail)
function buildEmailHtml(data) {
  const {
    iterationName, iterationVersion, startDate, endDate,
    totalCases, passed, failed, blocked, skipped, notExecuted, passRate,
    totalBugs, fatal, severe, normal, tip, openBugs, closedBugs,
    conclusion, customNote, reportLink,
  } = data;

  // Execution stats progress bar segments
  const barTotal = totalCases || 1;
  const passedWidth = ((passed / barTotal) * 100).toFixed(1);
  const failedWidth = ((failed / barTotal) * 100).toFixed(1);
  const blockedWidth = ((blocked / barTotal) * 100).toFixed(1);
  const skippedWidth = ((skipped / barTotal) * 100).toFixed(1);
  const notExecutedWidth = ((notExecuted / barTotal) * 100).toFixed(1);

  // Bug severity bar heights (max value = 60px)
  const bugMax = Math.max(fatal || 0, severe || 0, normal || 0, tip || 0, 1);
  const fatalHeight = Math.max(((fatal || 0) / bugMax) * 60, fatal > 0 ? 20 : 0);
  const severeHeight = Math.max(((severe || 0) / bugMax) * 60, severe > 0 ? 20 : 0);
  const normalHeight = Math.max(((normal || 0) / bugMax) * 60, normal > 0 ? 20 : 0);
  const tipHeight = Math.max(((tip || 0) / bugMax) * 60, tip > 0 ? 20 : 0);

  const fontStack = "'Microsoft YaHei','PingFang SC','Helvetica Neue',Arial,sans-serif";

  // Build conclusion section
  const conclusionHtml = conclusion
    ? `<table width="600" bgcolor="#F9FAFB" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:8px;margin-bottom:16px;">
        <tr><td style="padding:20px 32px;font-size:14px;color:#374151;line-height:1.6;${fontStack}">
          <div style="font-size:16px;font-weight:500;color:#111827;margin-bottom:8px;">测试结论</div>
          <div style="white-space:pre-wrap;">${conclusion.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
        </td></tr>
      </table>`
    : '';

  // Build custom note section
  const noteHtml = customNote
    ? `<div style="border-top:1px solid #E5E7EB;margin-top:16px;padding-top:16px;">
        <div style="font-size:13px;font-weight:500;color:#6B7280;">附言</div>
        <div style="font-size:14px;color:#374151;margin-top:4px;white-space:pre-wrap;">${customNote.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
      </div>`
    : '';

  // Bug bars HTML
  const bugBarsHtml = (totalBugs > 0)
    ? `<table width="536" cellpadding="0" cellspacing="4" style="margin:12px 0;">
        <tr>
          <td width="134" valign="bottom" align="center">
            ${fatal > 0 ? `<div style="background:#DC2626;width:60px;height:${fatalHeight}px;border-radius:4px 4px 0 0;display:inline-block;text-align:center;line-height:${fatalHeight}px;color:#fff;font-size:14px;font-weight:600;">${fatal}</div>` : `<div style="display:inline-block;font-size:14px;color:#9CA3AF;">0</div>`}
            <div style="font-size:11px;color:#6B7280;margin-top:4px;">致命</div>
          </td>
          <td width="134" valign="bottom" align="center">
            ${severe > 0 ? `<div style="background:#EA580C;width:60px;height:${severeHeight}px;border-radius:4px 4px 0 0;display:inline-block;text-align:center;line-height:${severeHeight}px;color:#fff;font-size:14px;font-weight:600;">${severe}</div>` : `<div style="display:inline-block;font-size:14px;color:#9CA3AF;">0</div>`}
            <div style="font-size:11px;color:#6B7280;margin-top:4px;">严重</div>
          </td>
          <td width="134" valign="bottom" align="center">
            ${normal > 0 ? `<div style="background:#D97706;width:60px;height:${normalHeight}px;border-radius:4px 4px 0 0;display:inline-block;text-align:center;line-height:${normalHeight}px;color:#fff;font-size:14px;font-weight:600;">${normal}</div>` : `<div style="display:inline-block;font-size:14px;color:#9CA3AF;">0</div>`}
            <div style="font-size:11px;color:#6B7280;margin-top:4px;">一般</div>
          </td>
          <td width="134" valign="bottom" align="center">
            ${tip > 0 ? `<div style="background:#6B7280;width:60px;height:${tipHeight}px;border-radius:4px 4px 0 0;display:inline-block;text-align:center;line-height:${tipHeight}px;color:#fff;font-size:14px;font-weight:600;">${tip}</div>` : `<div style="display:inline-block;font-size:14px;color:#9CA3AF;">0</div>`}
            <div style="font-size:11px;color:#6B7280;margin-top:4px;">提示</div>
          </td>
        </tr>
      </table>
      <div style="font-size:13px;color:#6B7280;">Bug 总数：${totalBugs} · 未关闭：${openBugs} · 已关闭：${closedBugs}</div>`
    : `<div style="font-size:14px;color:#6B7280;text-align:center;padding:20px 0;">暂无缺陷数据</div>`;

  return `<div style="max-width:600px;margin:0 auto;font-family:${fontStack};font-size:14px;line-height:1.6;color:#374151;">
  <!-- Header -->
  <table width="600" bgcolor="#4F46E5" cellpadding="0" cellspacing="0" style="border-radius:8px 8px 0 0;">
    <tr>
      <td style="padding:24px 32px;color:#ffffff;font-size:20px;font-weight:600;font-family:${fontStack}">
        迭代测试报告
      </td>
    </tr>
    <tr>
      <td style="padding:0 32px 16px;color:#E0E7FF;font-size:14px;font-family:${fontStack}">
        ${iterationName}${iterationVersion ? ' · ' + iterationVersion : ''} · ${startDate} ~ ${endDate}
      </td>
    </tr>
  </table>

  <!-- Execution Stats -->
  <table width="600" bgcolor="#ffffff" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:8px;margin-bottom:16px;">
    <tr>
      <td style="padding:20px 32px;font-size:16px;font-weight:500;color:#111827;font-family:${fontStack}">
        用例执行统计
      </td>
    </tr>
    <tr>
      <td style="padding:8px 32px;">
        <table width="536" cellpadding="0" cellspacing="0">
          <tr>
            <td width="107" align="center" style="font-family:${fontStack}">
              <div style="font-size:24px;font-weight:700;color:#10B981;">${passed}</div>
              <div style="font-size:12px;color:#6B7280;">通过</div>
            </td>
            <td width="107" align="center" style="font-family:${fontStack}">
              <div style="font-size:24px;font-weight:700;color:#EF4444;">${failed}</div>
              <div style="font-size:12px;color:#6B7280;">失败</div>
            </td>
            <td width="107" align="center" style="font-family:${fontStack}">
              <div style="font-size:24px;font-weight:700;color:#F59E0B;">${blocked}</div>
              <div style="font-size:12px;color:#6B7280;">阻塞</div>
            </td>
            <td width="107" align="center" style="font-family:${fontStack}">
              <div style="font-size:24px;font-weight:700;color:#3B82F6;">${skipped}</div>
              <div style="font-size:12px;color:#6B7280;">跳过</div>
            </td>
            <td width="107" align="center" style="font-family:${fontStack}">
              <div style="font-size:24px;font-weight:700;color:#9CA3AF;">${notExecuted}</div>
              <div style="font-size:12px;color:#6B7280;">未执行</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:12px 32px 20px;">
        <div style="background:#E5E7EB;border-radius:6px;height:8px;overflow:hidden;">
          <div style="float:left;width:${passedWidth}%;height:8px;background:#10B981;"></div>
          <div style="float:left;width:${failedWidth}%;height:8px;background:#EF4444;"></div>
          <div style="float:left;width:${blockedWidth}%;height:8px;background:#F59E0B;"></div>
          <div style="float:left;width:${skippedWidth}%;height:8px;background:#3B82F6;"></div>
          <div style="float:left;width:${notExecutedWidth}%;height:8px;background:#9CA3AF;"></div>
        </div>
        <div style="font-size:14px;color:#374151;margin-top:8px;font-family:${fontStack}">
          通过率：${passRate}% · 总数：${totalCases}
        </div>
      </td>
    </tr>
  </table>

  <!-- Bug Stats -->
  <table width="600" bgcolor="#ffffff" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:8px;margin-bottom:16px;">
    <tr>
      <td style="padding:20px 32px;font-size:16px;font-weight:500;color:#111827;font-family:${fontStack}">
        缺陷统计
      </td>
    </tr>
    <tr>
      <td style="padding:12px 32px;">
        ${bugBarsHtml}
      </td>
    </tr>
  </table>

  <!-- Conclusion + Note -->
  ${conclusionHtml}
  ${customNote ? `<table width="600" bgcolor="#F9FAFB" cellpadding="0" cellspacing="0" style="border:1px solid #E5E7EB;border-radius:8px;margin-bottom:16px;">
    <tr><td style="padding:20px 32px;font-size:14px;color:#374151;line-height:1.6;font-family:${fontStack}">
      ${noteHtml}
    </td></tr>
  </table>` : ''}

  <!-- Footer -->
  <table width="600" bgcolor="#F9FAFB" cellpadding="0" cellspacing="0">
    <tr>
      <td style="padding:16px 32px;font-size:12px;color:#9CA3AF;text-align:center;font-family:${fontStack}">
        此邮件由 TestFlow 测试管理平台自动发送${reportLink ? ` · <a href="${reportLink}" style="color:#4F46E5;">查看完整报告</a>` : ''}
      </td>
    </tr>
  </table>
</div>`;
}

// Build plain text email (fallback for clients that don't render HTML)
function buildEmailText(data) {
  const { iterationName, iterationVersion, startDate, endDate,
    totalCases, passed, failed, blocked, skipped, notExecuted, passRate,
    totalBugs, fatal, severe, normal, tip, openBugs,
    conclusion, customNote } = data;

  let text = `迭代测试报告\n${iterationName}${iterationVersion ? ' · ' + iterationVersion : ''}\n${startDate} ~ ${endDate}\n\n`;
  text += `--- 用例执行统计 ---\n总数: ${totalCases} | 通过: ${passed} | 失败: ${failed} | 阻塞: ${blocked} | 跳过: ${skipped} | 未执行: ${notExecuted}\n通过率: ${passRate}%\n\n`;
  text += `--- 缺陷统计 ---\nBug总数: ${totalBugs} | 致命: ${fatal} | 严重: ${severe} | 一般: ${normal} | 提示: ${tip}\n未关闭: ${openBugs}\n\n`;
  if (conclusion) text += `--- 测试结论 ---\n${conclusion}\n\n`;
  if (customNote) text += `--- 附言 ---\n${customNote}\n\n`;
  text += `此邮件由 TestFlow 测试管理平台自动发送`;
  return text;
}

// Send report email
async function sendReportEmail(reportId, senderId, recipients, subject, customNote, includeCharts = true) {
  // Load report data
  const report = db.prepare(`
    SELECT r.*, i.name as iteration_name, i.version as iteration_version,
           i.start_date, i.end_date
    FROM reports r
    LEFT JOIN iterations i ON r.iteration_id = i.id
    WHERE r.id = ?
  `).get(reportId);

  if (!report) {
    throw new Error('报告不存在');
  }

  // Load statistics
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

  // Build email data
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
    customNote: customNote || '',
    reportLink: '',
  };

  // Get SMTP config and send
  const smtpConfig = getSmtpConfig();
  if (!smtpConfig.smtp_user || !smtpConfig.smtp_password) {
    throw new Error('SMTP 未配置，请在邮件配置页面设置发件账号');
  }

  const html = includeCharts ? buildEmailHtml(emailData) : buildEmailText(emailData);
  const text = buildEmailText(emailData);

  const transporter = createTransporter(smtpConfig);

  try {
    const result = await transporter.sendMail({
      from: `"${smtpConfig.smtp_from_name}" <${smtpConfig.smtp_user}>`,
      to: recipients.join(','),
      subject: subject || `[迭代测试报告] ${emailData.iterationName}${emailData.iterationVersion ? ' - ' + emailData.iterationVersion : ''}`,
      html,
      text,
    });

    // Log success
    db.prepare(`
      INSERT INTO email_logs (report_id, sender_id, recipients, subject, custom_note, status, sent_at)
      VALUES (?, ?, ?, ?, ?, 'sent', datetime('now'))
    `).run(reportId, senderId, JSON.stringify(recipients), subject || `[迭代测试报告] ${emailData.iterationName}`, customNote || null);

    db.save();
    transporter.close();

    return {
      success: true,
      data: {
        report_id: reportId,
        sent_at: new Date().toISOString(),
        recipients,
        subject: subject || `[迭代测试报告] ${emailData.iterationName}`,
      },
    };
  } catch (err) {
    // Log failure
    db.prepare(`
      INSERT INTO email_logs (report_id, sender_id, recipients, subject, custom_note, status, error_message, sent_at)
      VALUES (?, ?, ?, ?, ?, 'failed', ?, datetime('now'))
    `).run(reportId, senderId, JSON.stringify(recipients), subject || `[迭代测试报告] ${emailData.iterationName}`, customNote || null, err.message);

    db.save();
    transporter.close();

    throw new Error(`邮件发送失败：${err.message}`);
  }
}

// Get email logs for a report
function getEmailLogs(reportId) {
  const logs = db.prepare(`
    SELECT el.*, u.display_name as sender_name
    FROM email_logs el
    LEFT JOIN users u ON el.sender_id = u.id
    WHERE el.report_id = ?
    ORDER BY el.sent_at DESC
  `).all(reportId);

  // Parse recipients JSON
  return logs.map(log => ({
    ...log,
    recipients: JSON.parse(log.recipients || '[]'),
  }));
}

module.exports = {
  SMTP_PRESETS,
  getSmtpConfig,
  updateSmtpConfig,
  maskPassword,
  testSmtpConnection,
  sendReportEmail,
  getEmailLogs,
  buildEmailHtml,
  buildEmailText,
};
