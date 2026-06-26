const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

// GET /api/projects/:projectId/reports
router.get('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const reports = db.prepare(`
    SELECT r.*,
           u.display_name as generated_by_name,
           i.name as iteration_name
    FROM reports r
    LEFT JOIN users u ON r.generated_by = u.id
    LEFT JOIN iterations i ON r.iteration_id = i.id
    WHERE r.project_id = ?
    ORDER BY r.generated_at DESC
  `).all(projectId);

  res.json({ success: true, data: reports });
});

// POST /api/projects/:projectId/reports
router.post('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const { iteration_id, conclusion } = req.body;

  if (!iteration_id) {
    return res.status(400).json({ success: false, error: '迭代ID不能为空' });
  }

  const iteration = db.prepare('SELECT * FROM iterations WHERE id = ? AND project_id = ?').get(iteration_id, projectId);
  if (!iteration) {
    return res.status(404).json({ success: false, error: '迭代不存在' });
  }

  const result = db.prepare(
    'INSERT INTO reports (project_id, iteration_id, conclusion, generated_by) VALUES (?, ?, ?, ?)'
  ).run(projectId, iteration_id, conclusion || null, req.user.id);

  const report = db.prepare(`
    SELECT r.*,
           u.display_name as generated_by_name,
           i.name as iteration_name
    FROM reports r
    LEFT JOIN users u ON r.generated_by = u.id
    LEFT JOIN iterations i ON r.iteration_id = i.id
    WHERE r.id = ?
  `).get(result.lastInsertRowid);

  res.json({ success: true, data: report });
});

// GET /api/reports/:id
router.get('/:id', authMiddleware, (req, res) => {
  const report = db.prepare(`
    SELECT r.*,
           u.display_name as generated_by_name,
           i.name as iteration_name
    FROM reports r
    LEFT JOIN users u ON r.generated_by = u.id
    LEFT JOIN iterations i ON r.iteration_id = i.id
    WHERE r.id = ?
  `).get(req.params.id);

  if (!report) {
    return res.status(404).json({ success: false, error: '报告不存在' });
  }

  // Computed statistics for the iteration
  const stats = db.prepare(`
    SELECT
      COUNT(*) as total_cases,
      SUM(CASE WHEN execution_status = 'passed' THEN 1 ELSE 0 END) as passed,
      SUM(CASE WHEN execution_status = 'failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN execution_status = 'blocked' THEN 1 ELSE 0 END) as blocked,
      SUM(CASE WHEN execution_status = 'skipped' THEN 1 ELSE 0 END) as skipped,
      SUM(CASE WHEN execution_status = 'not_executed' THEN 1 ELSE 0 END) as not_executed
    FROM iteration_cases WHERE iteration_id = ?
  `).get(report.iteration_id);

  const bugStats = db.prepare(`
    SELECT
      COUNT(*) as total_bugs,
      SUM(CASE WHEN severity = 'fatal' THEN 1 ELSE 0 END) as fatal,
      SUM(CASE WHEN severity = 'severe' THEN 1 ELSE 0 END) as severe,
      SUM(CASE WHEN severity = 'normal' THEN 1 ELSE 0 END) as normal,
      SUM(CASE WHEN severity = 'tip' THEN 1 ELSE 0 END) as tip,
      SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed,
      SUM(CASE WHEN status = 'fixed' THEN 1 ELSE 0 END) as fixed
    FROM bugs WHERE iteration_id = ?
  `).get(report.iteration_id);

  // Bug priority distribution
  const bugPriorityStats = db.prepare(`
    SELECT
      SUM(CASE WHEN priority = 'high' THEN 1 ELSE 0 END) as high,
      SUM(CASE WHEN priority = 'medium' THEN 1 ELSE 0 END) as medium,
      SUM(CASE WHEN priority = 'low' THEN 1 ELSE 0 END) as low
    FROM bugs WHERE iteration_id = ?
  `).get(report.iteration_id);

  const passRate = stats.total_cases > 0
    ? ((stats.passed / stats.total_cases) * 100).toFixed(1)
    : '0.0';

  res.json({
    success: true,
    data: {
      ...report,
      statistics: {
        execution: stats,
        bugs: {
          total_bugs: bugStats.total_bugs || 0,
          closed: bugStats.closed || 0,
          fixed: bugStats.fixed || 0,
          by_severity: {
            fatal: bugStats.fatal || 0,
            severe: bugStats.severe || 0,
            normal: bugStats.normal || 0,
            tip: bugStats.tip || 0,
          },
          by_priority: {
            high: bugPriorityStats.high || 0,
            medium: bugPriorityStats.medium || 0,
            low: bugPriorityStats.low || 0,
          },
        },
        pass_rate: parseFloat(passRate),
      },
    },
  });
});

// PUT /api/reports/:id - Update report
router.put('/:id', authMiddleware, (req, res) => {
  const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(req.params.id);
  if (!report) {
    return res.status(404).json({ success: false, error: '报告不存在' });
  }

  const { conclusion } = req.body;
  db.prepare('UPDATE reports SET conclusion = ? WHERE id = ?').run(conclusion || null, req.params.id);

  const updated = db.prepare(`
    SELECT r.*,
           u.display_name as generated_by_name,
           i.name as iteration_name
    FROM reports r
    LEFT JOIN users u ON r.generated_by = u.id
    LEFT JOIN iterations i ON r.iteration_id = i.id
    WHERE r.id = ?
  `).get(req.params.id);

  res.json({ success: true, data: updated });
});

module.exports = router;
