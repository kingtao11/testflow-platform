const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

// GET /api/projects/:projectId/users
router.get('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;

  // Return all users (in a real app, you'd filter by project membership)
  const users = db.prepare('SELECT id, username, display_name, email, role, created_at FROM users ORDER BY id').all();
  res.json({ success: true, data: users });
});

module.exports = router;
