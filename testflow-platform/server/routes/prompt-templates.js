const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');

router.use(authMiddleware);

// GET /api/projects/:projectId/ai/templates - List templates (system + project)
router.get('/', (req, res) => {
  const { projectId } = req.params;
  const { type } = req.query;

  let sql = `SELECT * FROM ai_prompt_templates WHERE (project_id = ? OR project_id = 0)`;
  const params = [parseInt(projectId)];

  if (type && ['system', 'dimension_analysis', 'round_generation', 'self_review', 'supplement'].includes(type)) {
    sql += ` AND type = ?`;
    params.push(type);
  }

  sql += ` ORDER BY project_id DESC, sort_order ASC, id ASC`;

  try {
    const templates = db.prepare(sql).all(...params);
    res.json({ success: true, data: templates });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// GET /api/projects/:projectId/ai/templates/:id - Get single template
router.get('/:id', (req, res) => {
  const { projectId, id } = req.params;

  try {
    const template = db.prepare(
      `SELECT * FROM ai_prompt_templates WHERE id = ? AND (project_id = ? OR project_id = 0)`
    ).get(parseInt(id), parseInt(projectId));

    if (!template) {
      return res.status(404).json({ success: false, error: '模板不存在' });
    }

    res.json({ success: true, data: template });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// POST /api/projects/:projectId/ai/templates - Create project template
router.post('/', (req, res) => {
  const { projectId } = req.params;
  const { name, description, type, content, is_default } = req.body;
  const userId = req.user.id;

  // Validate
  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, error: '模板名称不能为空' });
  }
  if (!type || !['system', 'dimension_analysis', 'round_generation', 'self_review', 'supplement'].includes(type)) {
    return res.status(400).json({ success: false, error: '无效的模板类型' });
  }
  if (!content || !content.trim()) {
    return res.status(400).json({ success: false, error: '模板内容不能为空' });
  }

  // Extract variables from content
  const varMatches = content.match(/\{\{(\w+)\}\}/g) || [];
  const variables = [...new Set(varMatches.map(m => m.replace(/^\{\{|\}\}$/g, '')))];

  try {
    // If this is set as default, unset other defaults of same type in this project
    if (is_default) {
      db.prepare(
        `UPDATE ai_prompt_templates SET is_default = 0 WHERE project_id = ? AND type = ? AND is_default = 1`
      ).run(parseInt(projectId), type);
    }

    const result = db.prepare(
      `INSERT INTO ai_prompt_templates (project_id, name, description, type, content, variables, is_default, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(parseInt(projectId), name.trim(), (description || '').trim(), type, content.trim(), JSON.stringify(variables), is_default ? 1 : 0, userId);

    db.save();

    const template = db.prepare('SELECT * FROM ai_prompt_templates WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ success: true, data: template });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// PUT /api/projects/:projectId/ai/templates/:id - Update template
router.put('/:id', (req, res) => {
  const { projectId, id } = req.params;
  const { name, description, type, content, is_default } = req.body;

  try {
    const existing = db.prepare(
      `SELECT * FROM ai_prompt_templates WHERE id = ? AND (project_id = ? OR project_id = 0)`
    ).get(parseInt(id), parseInt(projectId));

    if (!existing) {
      return res.status(404).json({ success: false, error: '模板不存在' });
    }

    // Cannot modify system templates
    if (existing.project_id === 0) {
      return res.status(403).json({ success: false, error: '系统模板不可修改，请基于它创建项目模板' });
    }

    // Extract variables from content if content changed
    const newContent = content || existing.content;
    const newType = type || existing.type;

    if (!newType || !['system', 'dimension_analysis', 'round_generation', 'self_review', 'supplement'].includes(newType)) {
      return res.status(400).json({ success: false, error: '无效的模板类型' });
    }

    const varMatches = newContent.match(/\{\{(\w+)\}\}/g) || [];
    const variables = [...new Set(varMatches.map(m => m.replace(/^\{\{|\}\}$/g, '')))];

    // If set as default, unset other defaults
    if (is_default) {
      db.prepare(
        `UPDATE ai_prompt_templates SET is_default = 0 WHERE project_id = ? AND type = ? AND is_default = 1 AND id != ?`
      ).run(parseInt(projectId), newType, parseInt(id));
    }

    db.prepare(
      `UPDATE ai_prompt_templates SET name = ?, description = ?, type = ?, content = ?, variables = ?, is_default = ?, updated_at = datetime('now')
       WHERE id = ? AND project_id = ?`
    ).run(
      (name || existing.name).trim(),
      (description !== undefined ? description : existing.description || '').trim(),
      newType,
      newContent.trim(),
      JSON.stringify(variables),
      is_default !== undefined ? (is_default ? 1 : 0) : existing.is_default,
      parseInt(id),
      parseInt(projectId)
    );

    db.save();

    const updated = db.prepare('SELECT * FROM ai_prompt_templates WHERE id = ?').get(parseInt(id));
    res.json({ success: true, data: updated });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// DELETE /api/projects/:projectId/ai/templates/:id - Delete template
router.delete('/:id', (req, res) => {
  const { projectId, id } = req.params;

  try {
    const existing = db.prepare(
      `SELECT * FROM ai_prompt_templates WHERE id = ? AND (project_id = ? OR project_id = 0)`
    ).get(parseInt(id), parseInt(projectId));

    if (!existing) {
      return res.status(404).json({ success: false, error: '模板不存在' });
    }

    if (existing.project_id === 0) {
      return res.status(403).json({ success: false, error: '系统模板不可删除' });
    }

    db.prepare('DELETE FROM ai_prompt_templates WHERE id = ? AND project_id = ?').run(parseInt(id), parseInt(projectId));
    db.save();

    res.json({ success: true, message: '模板已删除' });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// POST /api/projects/:projectId/ai/templates/:id/set-default - Set as default
router.post('/:id/set-default', (req, res) => {
  const { projectId, id } = req.params;

  try {
    const existing = db.prepare(
      `SELECT * FROM ai_prompt_templates WHERE id = ? AND (project_id = ? OR project_id = 0)`
    ).get(parseInt(id), parseInt(projectId));

    if (!existing) {
      return res.status(404).json({ success: false, error: '模板不存在' });
    }

    // Unset all defaults for this type in this project
    db.prepare(
      `UPDATE ai_prompt_templates SET is_default = 0 WHERE project_id = ? AND type = ? AND is_default = 1`
    ).run(parseInt(projectId), existing.type);

    // Set this as default
    db.prepare(
      `UPDATE ai_prompt_templates SET is_default = 1, updated_at = datetime('now') WHERE id = ?`
    ).run(parseInt(id));

    db.save();

    res.json({ success: true, message: '已设为默认模板' });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// POST /api/projects/:projectId/ai/templates/preview - Preview template rendering
router.post('/preview', (req, res) => {
  const { content, variables } = req.body;

  if (!content) {
    return res.status(400).json({ success: false, error: '模板内容不能为空' });
  }

  // Render with sample data
  const rendered = renderTemplatePreview(content, variables || {});

  res.json({ success: true, data: { rendered } });
});

/**
 * Preview-only template rendering with sample data fallback
 */
function renderTemplatePreview(template, variables) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, varName) => {
    if (variables[varName] !== undefined && variables[varName] !== null) {
      const value = String(variables[varName]);
      if (varName === 'kb_context' && value.length > 500) {
        return value.slice(0, 500) + '\n...(内容已截断)';
      }
      return value;
    }
    // Fallback sample values for preview
    const fallbacks = {
      project_name: '【示例】演示项目',
      suite_name: '【示例】用户模块',
      description: '【示例】用户注册功能，支持手机号和邮箱两种注册方式',
      dimensions: 'functional, boundary, exception',
      dimension_labels: '功能验证、边界值、异常场景',
      uncovered_scenarios: '【示例】密码强度校验、手机号格式验证、邮箱格式验证',
      existing_titles: '【示例】用户注册-正常流程\n【示例】用户注册-手机号为空',
      existing_cases: '【示例】已有用例列表...',
      round: '1',
      batch_size: '8',
      max_count: '5',
      priority_hint: 'mixed',
      kb_context: '【此处为知识库检索结果，实际生成时会自动填充】',
      case_list: '【示例】1. [functional] 用户注册流程验证\n  步骤: ...\n  预期: ...',
    };
    return fallbacks[varName] || `【{{${varName}}} 实际值将在生成时填充】`;
  });
}

module.exports = router;
