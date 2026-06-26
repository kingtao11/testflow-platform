const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

// Auto-calculate iteration status based on dates
function calcStatus(iteration) {
  const now = new Date().toISOString().slice(0, 10);
  if (now < iteration.start_date) return 'not_started';
  if (now > iteration.end_date) return 'completed';
  return 'in_progress';
}

// GET /api/projects/:projectId/iterations
router.get('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const { status } = req.query;

  // Fetch all iterations for the project first
  const iterations = db.prepare(`
    SELECT i.*, u.display_name as created_by_name
    FROM iterations i
    LEFT JOIN users u ON i.created_by = u.id
    WHERE i.project_id = ?
    ORDER BY i.start_date DESC
  `).all(projectId);

  // Auto-calculate status and attach stats, then filter by calculated_status if requested
  const result = iterations.map(it => {
    const stats = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN execution_status = 'passed' THEN 1 ELSE 0 END) as passed,
        SUM(CASE WHEN execution_status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN execution_status = 'blocked' THEN 1 ELSE 0 END) as blocked,
        SUM(CASE WHEN execution_status = 'skipped' THEN 1 ELSE 0 END) as skipped,
        SUM(CASE WHEN execution_status = 'not_executed' THEN 1 ELSE 0 END) as not_executed
      FROM iteration_cases WHERE iteration_id = ?
    `).get(it.id);

    const bugCount = db.prepare('SELECT COUNT(*) as cnt FROM bugs WHERE iteration_id = ?').get(it.id).cnt;

    return {
      ...it,
      calculated_status: calcStatus(it),
      stats: {
        ...stats,
        bugs: bugCount,
      },
    };
  }).filter(it => {
    // Filter by calculated_status (matches frontend tab logic) or raw status
    if (!status) return true;
    return it.calculated_status === status || it.status === status;
  });

  res.json({ success: true, data: result });
});

// POST /api/projects/:projectId/iterations
router.post('/', authMiddleware, (req, res) => {
  const { projectId } = req.params;
  const { name, version, start_date, end_date, description, status } = req.body;

  if (!name || !start_date || !end_date) {
    return res.status(400).json({ success: false, error: '迭代名称、开始日期和结束日期不能为空' });
  }

  const result = db.prepare(
    `INSERT INTO iterations (project_id, name, version, start_date, end_date, description, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(projectId, name, version || null, start_date, end_date, description || null, status || 'not_started', req.user.id);

  const iteration = db.prepare(`
    SELECT i.*, u.display_name as created_by_name
    FROM iterations i
    LEFT JOIN users u ON i.created_by = u.id
    WHERE i.id = ?
  `).get(result.lastInsertRowid);

  res.json({ success: true, data: iteration });
});

// GET /api/iterations/:id
router.get('/:id', authMiddleware, (req, res) => {
  const iteration = db.prepare(`
    SELECT i.*, u.display_name as created_by_name
    FROM iterations i
    LEFT JOIN users u ON i.created_by = u.id
    WHERE i.id = ?
  `).get(req.params.id);

  if (!iteration) {
    return res.status(404).json({ success: false, error: '迭代不存在' });
  }

  // Stats
  const stats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN execution_status = 'passed' THEN 1 ELSE 0 END) as passed,
      SUM(CASE WHEN execution_status = 'failed' THEN 1 ELSE 0 END) as failed,
      SUM(CASE WHEN execution_status = 'blocked' THEN 1 ELSE 0 END) as blocked,
      SUM(CASE WHEN execution_status = 'skipped' THEN 1 ELSE 0 END) as skipped,
      SUM(CASE WHEN execution_status = 'not_executed' THEN 1 ELSE 0 END) as not_executed
    FROM iteration_cases WHERE iteration_id = ?
  `).get(req.params.id);

  const bugCount = db.prepare('SELECT COUNT(*) as cnt FROM bugs WHERE iteration_id = ?').get(req.params.id).cnt;

  res.json({
    success: true,
    data: {
      ...iteration,
      calculated_status: calcStatus(iteration),
      stats: {
        ...stats,
        bugs: bugCount,
      },
    },
  });
});

// PUT /api/iterations/:id
router.put('/:id', authMiddleware, (req, res) => {
  const iteration = db.prepare('SELECT * FROM iterations WHERE id = ?').get(req.params.id);
  if (!iteration) {
    return res.status(404).json({ success: false, error: '迭代不存在' });
  }

  const { name, version, start_date, end_date, description, status } = req.body;
  db.prepare(`
    UPDATE iterations
    SET name = COALESCE(?, name),
        version = COALESCE(?, version),
        start_date = COALESCE(?, start_date),
        end_date = COALESCE(?, end_date),
        description = COALESCE(?, description),
        status = COALESCE(?, status)
    WHERE id = ?
  `).run(
    name || null, version !== undefined ? version : null, start_date || null,
    end_date || null, description !== undefined ? description : null, status || null,
    req.params.id
  );

  const updated = db.prepare(`
    SELECT i.*, u.display_name as created_by_name
    FROM iterations i
    LEFT JOIN users u ON i.created_by = u.id
    WHERE i.id = ?
  `).get(req.params.id);

  res.json({ success: true, data: updated });
});

// POST /api/iterations/:id/cases - Add cases to iteration
router.post('/:id/cases', authMiddleware, (req, res) => {
  const iteration = db.prepare('SELECT * FROM iterations WHERE id = ?').get(req.params.id);
  if (!iteration) {
    return res.status(404).json({ success: false, error: '迭代不存在' });
  }

  const { case_ids, assignee_id } = req.body;
  if (!case_ids || !Array.isArray(case_ids)) {
    return res.status(400).json({ success: false, error: 'case_ids 必须是数组' });
  }

  const insert = db.prepare(
    'INSERT OR IGNORE INTO iteration_cases (iteration_id, case_id, assignee_id) VALUES (?, ?, ?)'
  );
  const addMany = db.transaction((ids) => {
    let added = 0;
    ids.forEach(cid => {
      const r = insert.run(req.params.id, cid, assignee_id || null);
      if (r.changes > 0) added++;
    });
    return added;
  });

  const added = addMany(case_ids);
  res.json({ success: true, data: { added } });
});

// PUT /api/iterations/:id/cases/:caseId — Update assignee for a single iteration case
router.put('/:id/cases/:caseId', authMiddleware, (req, res) => {
  const { id, caseId } = req.params;
  const { assignee_id } = req.body;

  const ic = db.prepare('SELECT * FROM iteration_cases WHERE iteration_id = ? AND case_id = ?').get(id, caseId);
  if (!ic) {
    return res.status(404).json({ success: false, error: '迭代用例关联不存在' });
  }

  db.prepare('UPDATE iteration_cases SET assignee_id = ? WHERE iteration_id = ? AND case_id = ?')
    .run(assignee_id || null, id, caseId);

  const updated = db.prepare(`
    SELECT ic.*, tc.case_number, tc.title, tc.priority, tc.tags,
           u.display_name as assignee_name
    FROM iteration_cases ic
    JOIN test_cases tc ON ic.case_id = tc.id
    LEFT JOIN users u ON ic.assignee_id = u.id
    WHERE ic.iteration_id = ? AND ic.case_id = ?
  `).get(id, caseId);

  res.json({ success: true, data: updated });
});

// PUT /api/iterations/:id/cases/batch-assign — Batch assign assignee
router.put('/:id/cases/batch-assign', authMiddleware, (req, res) => {
  const { id } = req.params;
  const { case_ids, assignee_id } = req.body;

  if (!case_ids || !Array.isArray(case_ids) || case_ids.length === 0) {
    return res.status(400).json({ success: false, error: 'case_ids 必须是非空数组' });
  }

  const update = db.prepare(
    'UPDATE iteration_cases SET assignee_id = ? WHERE iteration_id = ? AND case_id = ?'
  );
  const batchUpdate = db.transaction((ids) => {
    let updated = 0;
    ids.forEach(cid => {
      const r = update.run(assignee_id || null, id, cid);
      if (r.changes > 0) updated++;
    });
    return updated;
  });

  const updatedCount = batchUpdate(case_ids);
  res.json({ success: true, data: { updated: updatedCount } });
});

// DELETE /api/iterations/:id/cases/batch — Batch remove cases from iteration
router.delete('/:id/cases/batch', authMiddleware, (req, res) => {
  const { id } = req.params;
  const { case_ids } = req.body;

  if (!case_ids || !Array.isArray(case_ids) || case_ids.length === 0) {
    return res.status(400).json({ success: false, error: 'case_ids 必须是非空数组' });
  }

  const del = db.prepare(
    'DELETE FROM iteration_cases WHERE iteration_id = ? AND case_id = ?'
  );
  const batchDel = db.transaction((ids) => {
    let deleted = 0;
    ids.forEach(cid => {
      const r = del.run(id, cid);
      if (r.changes > 0) deleted++;
    });
    return deleted;
  });

  const deletedCount = batchDel(case_ids);
  res.json({ success: true, data: { deleted: deletedCount } });
});

// DELETE /api/iterations/:id/cases/:caseId
router.delete('/:id/cases/:caseId', authMiddleware, (req, res) => {
  db.prepare('DELETE FROM iteration_cases WHERE iteration_id = ? AND case_id = ?')
    .run(req.params.id, req.params.caseId);
  res.json({ success: true, data: null });
});

module.exports = router;
