const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

// GET /api/projects/:projectId/cases
router.get('/', authMiddleware, (req, res) => {
  try {
  const { projectId } = req.params;
  const { suite_id, priority, keyword, tags, page = 1, limit = 20, ai_generated, ai_dimension, exclude_iteration } = req.query;

  let where = 'WHERE c.project_id = ?';
  const params = [projectId];

  if (suite_id) {
    where += ' AND c.suite_id = ?';
    params.push(suite_id);
  }
  if (priority) {
    where += ' AND c.priority = ?';
    params.push(priority);
  }
  if (keyword) {
    where += ' AND (c.title LIKE ? OR c.case_number LIKE ?)';
    params.push(`%${keyword}%`, `%${keyword}%`);
  }
  if (tags) {
    where += ' AND (c.tags LIKE ?)';
    params.push(`%${tags}%`);
  }
  if (ai_generated !== undefined && ai_generated !== '') {
    where += ' AND c.ai_generated = ?';
    params.push(ai_generated === '1' || ai_generated === 'true' ? 1 : 0);
  }
  if (ai_dimension) {
    where += ' AND c.ai_dimension = ?';
    params.push(ai_dimension);
  }
  if (exclude_iteration) {
    // Exclude cases already linked to the specified iteration
    where += ' AND c.id NOT IN (SELECT case_id FROM iteration_cases WHERE iteration_id = ?)';
    params.push(exclude_iteration);
  }

  const countSql = `SELECT COUNT(*) as total FROM test_cases c ${where}`;
  const { total } = db.prepare(countSql).get(...params);

  const offset = (page - 1) * limit;
  const dataSql = `
    SELECT c.*, u.display_name as created_by_name
    FROM test_cases c
    LEFT JOIN users u ON c.created_by = u.id
    ${where}
    ORDER BY c.id DESC
    LIMIT ? OFFSET ?
  `;
  const cases = db.prepare(dataSql).all(...params, Number(limit), Number(offset));

  res.json({
    success: true,
    data: {
      list: cases,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        total_pages: Math.ceil(total / limit),
      },
    },
  });
  } catch(err) {
    console.error('Cases error:', err);
    res.status(500).json({ success: false, error: String(err) });
  }
});

// POST /api/projects/:projectId/cases
router.post('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const { suite_id, title, precondition, steps, expected_result, priority, tags } = req.body;

  if (!title || !expected_result) {
    return res.status(400).json({ success: false, error: '标题和预期结果不能为空' });
  }

  const project = db.prepare('SELECT key FROM projects WHERE id = ?').get(projectId);
  if (!project) {
    return res.status(404).json({ success: false, error: '项目不存在' });
  }

  // Auto-generate case number
  const lastCase = db.prepare(
    "SELECT case_number FROM test_cases WHERE case_number LIKE ? ORDER BY id DESC LIMIT 1"
  ).get(`TC-${project.key}-%`);
  let seq = 1;
  if (lastCase) {
    seq = parseInt(lastCase.case_number.split('-').pop()) + 1;
  }
  const caseNumber = `TC-${project.key}-${String(seq).padStart(4, '0')}`;

  const result = db.prepare(
    `INSERT INTO test_cases (case_number, project_id, suite_id, title, precondition, steps, expected_result, priority, tags, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(caseNumber, projectId, suite_id || null, title, precondition || null,
    typeof steps === 'string' ? steps : JSON.stringify(steps || []),
    expected_result, priority || 'P2', tags || null, req.user.id);

  const tc = db.prepare(`
    SELECT c.*, u.display_name as created_by_name
    FROM test_cases c
    LEFT JOIN users u ON c.created_by = u.id
    WHERE c.id = ?
  `).get(result.lastInsertRowid);

  res.json({ success: true, data: tc });
});

// POST /api/projects/:projectId/cases/import
router.post('/import', authMiddleware, (req, res) => {
  // Stub: import cases from file
  res.json({ success: true, data: { imported: 0, message: '导入功能开发中' } });
});

// GET /api/cases/:id
router.get('/:id', authMiddleware, (req, res) => {
  const tc = db.prepare(`
    SELECT c.*, u.display_name as created_by_name
    FROM test_cases c
    LEFT JOIN users u ON c.created_by = u.id
    WHERE c.id = ?
  `).get(req.params.id);

  if (!tc) {
    return res.status(404).json({ success: false, error: '测试用例不存在' });
  }
  res.json({ success: true, data: tc });
});

// PUT /api/cases/:id
router.put('/:id', authMiddleware, (req, res) => {
  const tc = db.prepare('SELECT * FROM test_cases WHERE id = ?').get(req.params.id);
  if (!tc) {
    return res.status(404).json({ success: false, error: '测试用例不存在' });
  }

  const { title, precondition, steps, expected_result, priority, tags, suite_id } = req.body;
  db.prepare(`
    UPDATE test_cases
    SET title = COALESCE(?, title),
        precondition = COALESCE(?, precondition),
        steps = COALESCE(?, steps),
        expected_result = COALESCE(?, expected_result),
        priority = COALESCE(?, priority),
        tags = COALESCE(?, tags),
        suite_id = COALESCE(?, suite_id),
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    title || null,
    precondition !== undefined ? precondition : null,
    steps !== undefined ? (typeof steps === 'string' ? steps : JSON.stringify(steps)) : null,
    expected_result || null,
    priority || null,
    tags !== undefined ? tags : null,
    suite_id !== undefined ? suite_id : null,
    req.params.id
  );

  const updated = db.prepare(`
    SELECT c.*, u.display_name as created_by_name
    FROM test_cases c
    LEFT JOIN users u ON c.created_by = u.id
    WHERE c.id = ?
  `).get(req.params.id);

  res.json({ success: true, data: updated });
});

// DELETE /api/cases/:id
router.delete('/:id', authMiddleware, (req, res) => {
  const tc = db.prepare('SELECT * FROM test_cases WHERE id = ?').get(req.params.id);
  if (!tc) {
    return res.status(404).json({ success: false, error: '测试用例不存在' });
  }
  db.prepare('DELETE FROM test_cases WHERE id = ?').run(req.params.id);
  res.json({ success: true, data: null });
});

module.exports = router;
