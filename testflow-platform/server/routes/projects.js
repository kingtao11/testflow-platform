const express = require('express');
const router = express.Router();
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

// GET /api/projects
router.get('/', authMiddleware, (req, res) => {
  const projects = db.prepare('SELECT * FROM projects ORDER BY created_at DESC').all();
  res.json({ success: true, data: projects });
});

// POST /api/projects
router.post('/', authMiddleware, (req, res) => {
  const { name, key, description } = req.body;
  if (!name || !key) {
    return res.status(400).json({ success: false, error: '项目名称和项目标识不能为空' });
  }
  try {
    const result = db.prepare('INSERT INTO projects (name, key, description) VALUES (?, ?, ?)').run(name, key, description || null);
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(result.lastInsertRowid);
    res.json({ success: true, data: project });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(400).json({ success: false, error: '项目标识已存在' });
    }
    throw err;
  }
});

// GET /api/projects/:id
router.get('/:id', authMiddleware, (req, res) => {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(req.params.id);
  if (!project) {
    return res.status(404).json({ success: false, error: '项目不存在' });
  }
  res.json({ success: true, data: project });
});

module.exports = router;
