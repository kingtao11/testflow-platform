const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Bug status transitions
const VALID_TRANSITIONS = {
  new: ['confirmed', 'fixing', 'closed'],
  confirmed: ['fixing', 'closed'],
  fixing: ['fixed', 'closed'],
  fixed: ['verified', 'fixing'], // fixed->fixing = reopen
  verified: ['closed'],
  closed: ['fixing'], // reopen
};

// GET /api/projects/:projectId/bugs
router.get('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const { status, severity, assignee_id, keyword } = req.query;

  let where = 'WHERE b.project_id = ?';
  const params = [projectId];

  if (status) {
    where += ' AND b.status = ?';
    params.push(status);
  }
  if (severity) {
    where += ' AND b.severity = ?';
    params.push(severity);
  }
  if (assignee_id) {
    where += ' AND b.assignee_id = ?';
    params.push(assignee_id);
  }
  if (keyword) {
    where += ' AND (b.title LIKE ? OR b.bug_number LIKE ?)';
    params.push(`%${keyword}%`, `%${keyword}%`);
  }

  const bugs = db.prepare(`
    SELECT b.*,
           creator.display_name as created_by_name,
           assignee.display_name as assignee_name
    FROM bugs b
    LEFT JOIN users creator ON b.created_by = creator.id
    LEFT JOIN users assignee ON b.assignee_id = assignee.id
    ${where}
    ORDER BY b.id DESC
  `).all(...params);

  // Compute stats for all bugs in the project (not just filtered)
  const stats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) as new,
      SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) as confirmed,
      SUM(CASE WHEN status = 'fixing' THEN 1 ELSE 0 END) as fixing,
      SUM(CASE WHEN status = 'fixed' THEN 1 ELSE 0 END) as fixed,
      SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) as verified,
      SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed
    FROM bugs WHERE project_id = ?
  `).get(projectId);

  res.json({ success: true, data: bugs, stats });
});

// POST /api/projects/:projectId/bugs
router.post('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const { iteration_id, case_id, title, description, severity, priority, assignee_id } = req.body;

  if (!title) {
    return res.status(400).json({ success: false, error: '缺陷标题不能为空' });
  }

  // Auto-generate bug number
  const lastBug = db.prepare("SELECT bug_number FROM bugs ORDER BY id DESC LIMIT 1").get();
  let seq = 1;
  if (lastBug) {
    seq = parseInt(lastBug.bug_number.split('-').pop()) + 1;
  }
  const bugNumber = `BUG-${String(seq).padStart(4, '0')}`;

  const result = db.prepare(`
    INSERT INTO bugs (bug_number, project_id, iteration_id, case_id, title, description, severity, priority, assignee_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(bugNumber, projectId, iteration_id || null, case_id || null, title,
    description || null, severity || 'normal', priority || 'medium', assignee_id || null, req.user.id);

  // Record initial status history
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)')
    .run(result.lastInsertRowid, null, 'new', req.user.id);

  const bug = db.prepare(`
    SELECT b.*,
           creator.display_name as created_by_name,
           assignee.display_name as assignee_name
    FROM bugs b
    LEFT JOIN users creator ON b.created_by = creator.id
    LEFT JOIN users assignee ON b.assignee_id = assignee.id
    WHERE b.id = ?
  `).get(result.lastInsertRowid);

  res.json({ success: true, data: bug });
});

// GET /api/bugs/:id
router.get('/:id', authMiddleware, (req, res) => {
  const bug = db.prepare(`
    SELECT b.*,
           creator.display_name as created_by_name,
           assignee.display_name as assignee_name
    FROM bugs b
    LEFT JOIN users creator ON b.created_by = creator.id
    LEFT JOIN users assignee ON b.assignee_id = assignee.id
    WHERE b.id = ?
  `).get(req.params.id);

  if (!bug) {
    return res.status(404).json({ success: false, error: '缺陷不存在' });
  }

  const comments = db.prepare(`
    SELECT bc.*, u.display_name as user_name
    FROM bug_comments bc
    LEFT JOIN users u ON bc.user_id = u.id
    WHERE bc.bug_id = ?
    ORDER BY bc.created_at ASC
  `).all(req.params.id);

  const history = db.prepare(`
    SELECT bsh.*, u.display_name as user_name
    FROM bug_status_history bsh
    LEFT JOIN users u ON bsh.user_id = u.id
    WHERE bsh.bug_id = ?
    ORDER BY bsh.created_at ASC
  `).all(req.params.id);

  res.json({ success: true, data: { ...bug, comments, status_history: history } });
});

// PUT /api/bugs/:id
router.put('/:id', authMiddleware, (req, res) => {
  const bug = db.prepare('SELECT * FROM bugs WHERE id = ?').get(req.params.id);
  if (!bug) {
    return res.status(404).json({ success: false, error: '缺陷不存在' });
  }

  const { title, description, severity, priority, assignee_id } = req.body;
  db.prepare(`
    UPDATE bugs
    SET title = COALESCE(?, title),
        description = COALESCE(?, description),
        severity = COALESCE(?, severity),
        priority = COALESCE(?, priority),
        assignee_id = COALESCE(?, assignee_id),
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    title || null, description !== undefined ? description : null, severity || null,
    priority || null, assignee_id !== undefined ? assignee_id : null, req.params.id
  );

  const updated = db.prepare(`
    SELECT b.*,
           creator.display_name as created_by_name,
           assignee.display_name as assignee_name
    FROM bugs b
    LEFT JOIN users creator ON b.created_by = creator.id
    LEFT JOIN users assignee ON b.assignee_id = assignee.id
    WHERE b.id = ?
  `).get(req.params.id);

  res.json({ success: true, data: updated });
});

// PUT /api/bugs/:id/status - Change bug status
router.put('/:id/status', authMiddleware, (req, res) => {
  const bug = db.prepare('SELECT * FROM bugs WHERE id = ?').get(req.params.id);
  if (!bug) {
    return res.status(404).json({ success: false, error: '缺陷不存在' });
  }

  const { status } = req.body;
  if (!status) {
    return res.status(400).json({ success: false, error: '状态不能为空' });
  }

  const allowed = VALID_TRANSITIONS[bug.status];
  if (!allowed || !allowed.includes(status)) {
    return res.status(400).json({
      success: false,
      error: `不允许从 "${bug.status}" 转换到 "${status}"，允许的转换: ${allowed ? allowed.join(', ') : '无'}`,
    });
  }

  db.prepare('UPDATE bugs SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, req.params.id);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)')
    .run(req.params.id, bug.status, status, req.user.id);

  const updated = db.prepare(`
    SELECT b.*,
           creator.display_name as created_by_name,
           assignee.display_name as assignee_name
    FROM bugs b
    LEFT JOIN users creator ON b.created_by = creator.id
    LEFT JOIN users assignee ON b.assignee_id = assignee.id
    WHERE b.id = ?
  `).get(req.params.id);

  res.json({ success: true, data: updated });
});

// POST /api/bugs/:id/comments
router.post('/:id/comments', authMiddleware, (req, res) => {
  const bug = db.prepare('SELECT * FROM bugs WHERE id = ?').get(req.params.id);
  if (!bug) {
    return res.status(404).json({ success: false, error: '缺陷不存在' });
  }

  const { content } = req.body;
  if (!content) {
    return res.status(400).json({ success: false, error: '评论内容不能为空' });
  }

  const result = db.prepare('INSERT INTO bug_comments (bug_id, user_id, content) VALUES (?, ?, ?)')
    .run(req.params.id, req.user.id, content);

  const comment = db.prepare(`
    SELECT bc.*, u.display_name as user_name
    FROM bug_comments bc
    LEFT JOIN users u ON bc.user_id = u.id
    WHERE bc.id = ?
  `).get(result.lastInsertRowid);

  res.json({ success: true, data: comment });
});

module.exports = router;
