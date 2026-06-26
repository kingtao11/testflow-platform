const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Build tree from flat list
function buildTree(suites, parentId = null) {
  return suites
    .filter(s => s.parent_id === parentId)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(s => ({ ...s, children: buildTree(suites, s.id) }));
}

// GET /api/projects/:projectId/suites
router.get('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const project = db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId);
  if (!project) {
    return res.status(404).json({ success: false, error: '项目不存在' });
  }
  const suites = db.prepare('SELECT * FROM test_suites WHERE project_id = ? ORDER BY sort_order').all(projectId);
  const tree = buildTree(suites);
  res.json({ success: true, data: tree });
});

// POST /api/projects/:projectId/suites
router.post('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const { name, parent_id } = req.body;
  if (!name) {
    return res.status(400).json({ success: false, error: '目录名称不能为空' });
  }
  const project = db.prepare('SELECT id FROM projects WHERE id = ?').get(projectId);
  if (!project) {
    return res.status(404).json({ success: false, error: '项目不存在' });
  }

  let path = '';
  let sortOrder = 0;
  if (parent_id) {
    const parent = db.prepare('SELECT * FROM test_suites WHERE id = ? AND project_id = ?').get(parent_id, projectId);
    if (!parent) {
      return res.status(404).json({ success: false, error: '父目录不存在' });
    }
    path = parent.path + '/' + parent.id;
    const maxSort = db.prepare('SELECT MAX(sort_order) as max_sort FROM test_suites WHERE parent_id = ?').get(parent_id);
    sortOrder = (maxSort.max_sort || 0) + 1;
  } else {
    const maxSort = db.prepare('SELECT MAX(sort_order) as max_sort FROM test_suites WHERE project_id = ? AND parent_id IS NULL').get(projectId);
    sortOrder = (maxSort.max_sort || 0) + 1;
  }

  const result = db.prepare(
    'INSERT INTO test_suites (project_id, parent_id, name, sort_order, path) VALUES (?, ?, ?, ?, ?)'
  ).run(projectId, parent_id || null, name, sortOrder, path);

  const suite = db.prepare('SELECT * FROM test_suites WHERE id = ?').get(result.lastInsertRowid);
  res.json({ success: true, data: suite });
});

// PUT /api/suites/:id
router.put('/:id', authMiddleware, (req, res) => {
  const { name, sort_order } = req.body;
  const suite = db.prepare('SELECT * FROM test_suites WHERE id = ?').get(req.params.id);
  if (!suite) {
    return res.status(404).json({ success: false, error: '目录不存在' });
  }
  db.prepare('UPDATE test_suites SET name = COALESCE(?, name), sort_order = COALESCE(?, sort_order) WHERE id = ?')
    .run(name || null, sort_order != null ? sort_order : null, req.params.id);
  const updated = db.prepare('SELECT * FROM test_suites WHERE id = ?').get(req.params.id);
  res.json({ success: true, data: updated });
});

// DELETE /api/suites/:id
router.delete('/:id', authMiddleware, (req, res) => {
  const suite = db.prepare('SELECT * FROM test_suites WHERE id = ?').get(req.params.id);
  if (!suite) {
    return res.status(404).json({ success: false, error: '目录不存在' });
  }
  // Check for children
  const childCount = db.prepare('SELECT COUNT(*) as cnt FROM test_suites WHERE parent_id = ?').get(req.params.id).cnt;
  if (childCount > 0) {
    return res.status(400).json({ success: false, error: '该目录下有子目录，无法删除' });
  }
  // Check for cases
  const caseCount = db.prepare('SELECT COUNT(*) as cnt FROM test_cases WHERE suite_id = ?').get(req.params.id).cnt;
  if (caseCount > 0) {
    return res.status(400).json({ success: false, error: '该目录下有测试用例，无法删除' });
  }
  db.prepare('DELETE FROM test_suites WHERE id = ?').run(req.params.id);
  res.json({ success: true, data: null });
});

module.exports = router;
