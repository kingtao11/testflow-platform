const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

// GET /api/iterations/:id/execution
router.get('/', authMiddleware, (req, res) => {
  const { id } = req.params;
  const { status, assignee_id } = req.query;

  const iteration = db.prepare('SELECT * FROM iterations WHERE id = ?').get(id);
  if (!iteration) {
    return res.status(404).json({ success: false, error: '迭代不存在' });
  }

  let where = 'WHERE ic.iteration_id = ?';
  const params = [id];

  if (status) {
    where += ' AND ic.execution_status = ?';
    params.push(status);
  }
  if (assignee_id) {
    where += ' AND ic.assignee_id = ?';
    params.push(assignee_id);
  }

  const rows = db.prepare(`
    SELECT ic.*,
           tc.case_number, tc.title, tc.priority, tc.tags,
           tc.steps, tc.expected_result, tc.precondition,
           u.display_name as assignee_name
    FROM iteration_cases ic
    JOIN test_cases tc ON ic.case_id = tc.id
    LEFT JOIN users u ON ic.assignee_id = u.id
    ${where}
    ORDER BY tc.case_number
  `).all(...params);

  res.json({ success: true, data: rows });
});

// PUT /api/iterations/:id/execution/cases/:caseId/execute
router.put('/cases/:caseId/execute', authMiddleware, (req, res) => {
  const { id, caseId } = req.params;
  const { status, note } = req.body;

  const validStatuses = ['not_executed', 'passed', 'failed', 'blocked', 'skipped'];
  if (!status || !validStatuses.includes(status)) {
    return res.status(400).json({ success: false, error: '无效的执行状态' });
  }

  const ic = db.prepare('SELECT * FROM iteration_cases WHERE iteration_id = ? AND case_id = ?').get(id, caseId);
  if (!ic) {
    return res.status(404).json({ success: false, error: '迭代用例关联不存在' });
  }

  db.prepare(`
    UPDATE iteration_cases
    SET execution_status = ?,
        execution_note = COALESCE(?, execution_note),
        executed_at = CASE WHEN ? = 'not_executed' THEN NULL ELSE CURRENT_TIMESTAMP END,
        assignee_id = CASE WHEN assignee_id IS NULL THEN ? ELSE assignee_id END
    WHERE iteration_id = ? AND case_id = ?
  `).run(status, note || null, status, req.user.id, id, caseId);

  const updated = db.prepare(`
    SELECT ic.*, tc.case_number, tc.title, tc.priority, tc.tags,
           tc.steps, tc.expected_result, tc.precondition,
           u.display_name as assignee_name
    FROM iteration_cases ic
    JOIN test_cases tc ON ic.case_id = tc.id
    LEFT JOIN users u ON ic.assignee_id = u.id
    WHERE ic.iteration_id = ? AND ic.case_id = ?
  `).get(id, caseId);

  res.json({ success: true, data: updated });
});

module.exports = router;
