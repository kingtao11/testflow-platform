const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');
const kbService = require('../services/kb-service');

router.use(authMiddleware);

// GET /api/projects/:projectId/ai/kb - List project KB configs
router.get('/', (req, res) => {
  const { projectId } = req.params;

  try {
    const configs = db.prepare(
      'SELECT * FROM ai_kb_configs WHERE project_id = ? ORDER BY created_at DESC'
    ).all(parseInt(projectId));

    res.json({ success: true, data: configs });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// GET /api/projects/:projectId/ai/kb/available - Get available KBs from ima
router.get('/available', async (req, res) => {
  try {
    const available = await kbService.getAvailableKBs();

    // Also get already-associated KB IDs to mark them
    const associated = db.prepare(
      'SELECT kb_id FROM ai_kb_configs WHERE project_id = ?'
    ).all(parseInt(req.params.projectId));
    const associatedIds = new Set(associated.map(a => a.kb_id));

    // Mark associated KBs
    const data = available.map(kb => ({
      ...kb,
      associated: associatedIds.has(kb.id || kb.kb_id),
    }));

    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// POST /api/projects/:projectId/ai/kb - Associate a KB
router.post('/', (req, res) => {
  const { projectId } = req.params;
  const { kb_id, kb_name, kb_type, max_results } = req.body;

  if (!kb_id || !kb_name) {
    return res.status(400).json({ success: false, error: '知识库 ID 和名称不能为空' });
  }

  try {
    // Check if already associated
    const existing = db.prepare(
      'SELECT id FROM ai_kb_configs WHERE project_id = ? AND kb_id = ?'
    ).get(parseInt(projectId), kb_id);

    if (existing) {
      return res.status(409).json({ success: false, error: '该知识库已关联' });
    }

    const result = db.prepare(
      `INSERT INTO ai_kb_configs (project_id, kb_id, kb_name, kb_type, max_results)
       VALUES (?, ?, ?, ?, ?)`
    ).run(parseInt(projectId), kb_id, kb_name, kb_type || 'shared', max_results || 3);

    db.save();

    const config = db.prepare('SELECT * FROM ai_kb_configs WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ success: true, data: config });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// PUT /api/projects/:projectId/ai/kb/:kbConfigId - Update KB config
router.put('/:kbConfigId', (req, res) => {
  const { projectId, kbConfigId } = req.params;
  const { enabled, max_results } = req.body;

  try {
    const existing = db.prepare(
      'SELECT * FROM ai_kb_configs WHERE id = ? AND project_id = ?'
    ).get(parseInt(kbConfigId), parseInt(projectId));

    if (!existing) {
      return res.status(404).json({ success: false, error: '知识库配置不存在' });
    }

    const updates = [];
    const params = [];

    if (enabled !== undefined) {
      updates.push('enabled = ?');
      params.push(enabled ? 1 : 0);
    }
    if (max_results !== undefined) {
      updates.push('max_results = ?');
      params.push(Math.max(1, Math.min(10, parseInt(max_results) || 3)));
    }

    if (updates.length > 0) {
      updates.push("updated_at = datetime('now')");
      db.prepare(
        `UPDATE ai_kb_configs SET ${updates.join(', ')} WHERE id = ?`
      ).run(...params, parseInt(kbConfigId));
      db.save();
    }

    const updated = db.prepare('SELECT * FROM ai_kb_configs WHERE id = ?').get(parseInt(kbConfigId));
    res.json({ success: true, data: updated });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// DELETE /api/projects/:projectId/ai/kb/:kbConfigId - Remove KB association
router.delete('/:kbConfigId', (req, res) => {
  const { projectId, kbConfigId } = req.params;

  try {
    const existing = db.prepare(
      'SELECT * FROM ai_kb_configs WHERE id = ? AND project_id = ?'
    ).get(parseInt(kbConfigId), parseInt(projectId));

    if (!existing) {
      return res.status(404).json({ success: false, error: '知识库配置不存在' });
    }

    db.prepare('DELETE FROM ai_kb_configs WHERE id = ?').run(parseInt(kbConfigId));
    db.save();

    res.json({ success: true, message: '已取消关联' });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

module.exports = router;
