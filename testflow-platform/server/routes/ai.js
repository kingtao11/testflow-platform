const express = require('express');
const router = express.Router({ mergeParams: true });
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');
const {
  getAIConfig, updateAIConfig, checkQuota,
  getSystemPrompt, buildRoundPrompt, buildSelfReviewPrompt, buildSupplementPrompt,
  callLLM, callLLMSync, parseAICases, parseDimensionAnalysis, parseSelfReview,
  coverageDrivenGenerate, getStats, testConnection,
  resolveSystemPrompt, resolveDimensionAnalysisPrompt, resolveRoundPrompt,
  resolveSelfReviewPrompt, resolveSupplementPrompt,
  PROVIDER_DEFAULTS, DIMENSION_LABELS,
} = require('../ai-service');
const kbService = require('../services/kb-service');
const crypto = require('crypto');

// All AI routes require auth
router.use(authMiddleware);

// POST /api/projects/:projectId/ai/generate - Coverage-driven multi-round generation (SSE stream)
router.post('/generate', async (req, res) => {
  const { projectId } = req.params;
  const { description, dimensions, suite_id, priority_hint, template_ids, kb_ids } = req.body;
  const userId = req.user.id;

  // Validate
  if (!description || description.trim().length < 10) {
    return res.status(400).json({ success: false, error: '功能描述至少需要 10 个字符' });
  }
  if (!dimensions || !Array.isArray(dimensions) || dimensions.length === 0) {
    return res.status(400).json({ success: false, error: '请至少选择一个测试维度' });
  }

  // Check quota
  const quota = checkQuota(userId);
  if (!quota.allowed) {
    return res.status(402).json({ success: false, error: quota.reason });
  }

  const config = getAIConfig();
  if (!config.api_key) {
    return res.status(503).json({ success: false, error: 'AI 服务未配置，请联系管理员配置 API Key' });
  }

  // Determine template_id for logging (use the primary template if multiple types specified)
  const primaryTemplateId = template_ids ? (
    template_ids.round_generation || template_ids.system || Object.values(template_ids).find(Boolean) || null
  ) : null;

  // Resolve template_ids defaults
  const templateIds = template_ids || {};

  // Create generation log
  const logResult = db.prepare(
    `INSERT INTO ai_generation_logs (user_id, project_id, suite_id, description, dimensions, max_count, model_provider, model_name, status, template_id, kb_ids)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'generating', ?, ?)`
  ).run(userId, parseInt(projectId), suite_id || null, description, JSON.stringify(dimensions), 0, config.model_provider, config.model_name,
    primaryTemplateId, kb_ids ? JSON.stringify(kb_ids) : null);
  const generationId = logResult.lastInsertRowid;
  db.save();

  // Set up SSE
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const sendSSE = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendSSE('start', { generation_id: generationId, message: '开始覆盖率驱动生成...' });

  const startTime = Date.now();
  let kbContext = '';
  let kbChunksCount = 0;

  try {
    // ---- Pre-generation: Knowledge Base Retrieval ----
    if (kb_ids && Array.isArray(kb_ids) && kb_ids.length > 0) {
      sendSSE('phase', { phase: 'kb_retrieval', message: '正在从知识库检索相关文档...' });

      try {
        const kbResult = await kbService.retrieveKnowledge(parseInt(projectId), kb_ids, description, 8000);
        kbContext = kbResult.context;
        kbChunksCount = kbResult.chunksCount;

        if (kbContext) {
          sendSSE('kb_context', {
            kb_count: kb_ids.length,
            chunks_count: kbChunksCount,
            total_chars: kbContext.length,
            message: `已从 ${kb_ids.length} 个知识库检索到 ${kbChunksCount} 段相关内容`,
          });
        } else {
          sendSSE('kb_context', {
            kb_count: kb_ids.length,
            chunks_count: 0,
            total_chars: 0,
            message: '知识库检索无匹配结果，将基于功能描述生成',
          });
        }
      } catch (kbErr) {
        console.error('KB retrieval failed:', kbErr.message);
        sendSSE('kb_context', {
          kb_count: kb_ids.length,
          chunks_count: 0,
          total_chars: 0,
          message: `知识库检索失败: ${kbErr.message}，将继续基于功能描述生成`,
        });
      }
    }

    // Update log with kb_chunks_count
    db.prepare('UPDATE ai_generation_logs SET kb_chunks_count = ? WHERE id = ?').run(kbChunksCount, generationId);
    db.save();

    // Use the multi-round coverage-driven generator with template + KB support
    const result = await coverageDrivenGenerate(
      description, dimensions, config, sendSSE,
      parseInt(projectId), templateIds, kbContext
    );

    const { cases, coverage, rounds } = result;
    const durationMs = Date.now() - startTime;

    // Update generation log
    db.prepare(
      `UPDATE ai_generation_logs SET actual_count = ?, duration_ms = ?, status = 'completed' WHERE id = ?`
    ).run(cases.length, durationMs, generationId);
    db.save();

    sendSSE('complete', {
      generation_id: generationId,
      total: cases.length,
      rounds,
      coverage,
      duration_ms: durationMs,
      message: `生成完成：${rounds} 轮，共 ${cases.length} 条高质量用例`,
    });
  } catch (err) {
    const durationMs = Date.now() - startTime;
    db.prepare(
      `UPDATE ai_generation_logs SET status = 'failed', error_message = ?, duration_ms = ? WHERE id = ?`
    ).run(err.message, durationMs, generationId);
    db.save();

    sendSSE('error', { message: err.message });
  }

  res.end();
});

// POST /api/projects/:projectId/ai/generate/:generationId/confirm - Confirm and save AI generated cases
router.post('/generate/:generationId/confirm', (req, res) => {
  const { projectId, generationId } = req.params;
  const { cases, suite_id } = req.body;
  const userId = req.user.id;

  if (!cases || !Array.isArray(cases) || cases.length === 0) {
    return res.status(400).json({ success: false, error: '请至少选择一条用例' });
  }

  try {
    // Get project key for case numbering
    const project = db.prepare('SELECT key FROM projects WHERE id = ?').get(parseInt(projectId));
    if (!project) {
      return res.status(404).json({ success: false, error: '项目不存在' });
    }

    // Get max case number
    const maxCase = db.prepare(
      "SELECT case_number FROM test_cases WHERE project_id = ? ORDER BY id DESC LIMIT 1"
    ).get(parseInt(projectId));
    let nextNum = 1;
    if (maxCase?.case_number) {
      const match = maxCase.case_number.match(/(\d+)$/);
      if (match) nextNum = parseInt(match[1]) + 1;
    }

    const targetSuiteId = suite_id || null;
    const createdIds = [];
    const createdNumbers = [];
    const promptHash = crypto.createHash('md5').update(JSON.stringify(cases.map(c => c.title))).digest('hex').slice(0, 16);

    const insertCase = db.prepare(
      `INSERT INTO test_cases (case_number, project_id, suite_id, title, precondition, steps, expected_result, priority, tags, created_by, ai_generated, ai_dimension, ai_prompt_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const c of cases) {
      const caseNumber = `TC-${project.key}-${String(nextNum).padStart(4, '0')}`;
      const steps = Array.isArray(c.steps) ? JSON.stringify(c.steps) : c.steps;
      insertCase.run(
        caseNumber,
        parseInt(projectId),
        c.suite_id || targetSuiteId,
        c.title,
        c.precondition || null,
        steps,
        c.expected_result,
        c.priority || 'P2',
        c.tags || 'AI生成',
        userId,
        1, // ai_generated
        c.ai_dimension || null,
        promptHash,
      );
      const rowId = db.prepare('SELECT last_insert_rowid() as id FROM test_cases').get()?.id || nextNum;
      createdIds.push(rowId);
      createdNumbers.push(caseNumber);
      nextNum++;
    }

    // Update generation log adopted count
    db.prepare(
      'UPDATE ai_generation_logs SET adopted_count = ? WHERE id = ?'
    ).run(cases.length, parseInt(generationId));

    db.save();

    res.json({
      success: true,
      data: {
        created_count: cases.length,
        case_ids: createdIds,
        case_numbers: createdNumbers,
      },
    });
  } catch (err) {
    console.error('Confirm AI cases error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/projects/:projectId/ai/supplement - AI supplement scenarios (unchanged, uses supplement flow)
router.post('/supplement', async (req, res) => {
  const { projectId } = req.params;
  const { suite_id, dimensions, max_count } = req.body;
  const userId = req.user.id;

  const dims = dimensions || ['boundary', 'exception'];
  const count = Math.min(Math.max(parseInt(max_count) || 10, 5), 50);

  // Check quota
  const quota = checkQuota(userId);
  if (!quota.allowed) {
    return res.status(402).json({ success: false, error: quota.reason });
  }

  const config = getAIConfig();
  if (!config.api_key) {
    return res.status(503).json({ success: false, error: 'AI 服务未配置' });
  }

  // Get existing cases in the suite
  let existingCases = [];
  if (suite_id) {
    existingCases = db.prepare(
      'SELECT title, ai_dimension, steps, expected_result FROM test_cases WHERE project_id = ? AND suite_id = ?'
    ).all(parseInt(projectId), suite_id);
  } else {
    existingCases = db.prepare(
      'SELECT title, ai_dimension, steps, expected_result FROM test_cases WHERE project_id = ? LIMIT 50'
    ).all(parseInt(projectId));
  }

  // Create generation log
  const logResult = db.prepare(
    `INSERT INTO ai_generation_logs (user_id, project_id, suite_id, description, dimensions, max_count, model_provider, model_name, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'generating')`
  ).run(userId, parseInt(projectId), suite_id || null, 'AI补充场景', JSON.stringify(dims), count, config.model_provider, config.model_name);
  const generationId = logResult.lastInsertRowid;
  db.save();

  // Set up SSE
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
  });

  const sendSSE = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendSSE('start', { generation_id: generationId, message: '开始分析已有用例...' });

  const startTime = Date.now();

  try {
    const systemPrompt = getSystemPrompt();
    const userPrompt = buildSupplementPrompt(existingCases, dims, count);
    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const fullContent = await callLLM(messages, config, (chunk) => {
      sendSSE('progress', { text_preview: chunk.slice(0, 50) });
    });

    const cases = parseAICases(fullContent);

    // Apply local quality filter (check duplicates against existing cases in DB)
    const existingSuiteCases = suite_id
      ? db.prepare('SELECT title FROM test_cases WHERE project_id = ? AND suite_id = ?').all(parseInt(projectId), suite_id).map(r => ({ title: r.title }))
      : [];
    const filterResult = localQualityFilter(cases, existingSuiteCases);
    const filtered = filterResult.accepted;

    if (filterResult.rejected.length > 0) {
      sendSSE('review', {
        generated: cases.length,
        accepted: filtered.length,
        rejected: filterResult.rejected.length,
        rejected_details: filterResult.rejected.map(r => ({ title: r.case.title, reason: r.reason })),
        message: `过滤 ${filterResult.rejected.length} 条低质量用例`,
      });
    }

    const durationMs = Date.now() - startTime;

    db.prepare(
      `UPDATE ai_generation_logs SET actual_count = ?, duration_ms = ?, status = 'completed' WHERE id = ?`
    ).run(filtered.length, durationMs, generationId);
    db.save();

    filtered.forEach((c, idx) => {
      sendSSE('case', { index: idx + 1, case: c });
    });

    sendSSE('complete', {
      generation_id: generationId,
      total: filtered.length,
      duration_ms: durationMs,
    });
  } catch (err) {
    const durationMs = Date.now() - startTime;
    db.prepare(
      `UPDATE ai_generation_logs SET status = 'failed', error_message = ?, duration_ms = ? WHERE id = ?`
    ).run(err.message, durationMs, generationId);
    db.save();

    sendSSE('error', { message: err.message });
  }

  res.end();
});

// GET /api/projects/:projectId/ai/stats - AI generation statistics
router.get('/stats', (req, res) => {
  const { projectId } = req.params;
  try {
    const stats = getStats(parseInt(projectId));
    // Add user quota info
    const quota = checkQuota(req.user.id);
    stats.user_quota = quota;
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/projects/:projectId/ai/quota - Check current user's quota
router.get('/quota', (req, res) => {
  const quota = checkQuota(req.user.id);
  res.json({ success: true, data: quota });
});

module.exports = router;
