const db = require('./db');
const crypto = require('crypto');

// Provider config mapping
const PROVIDER_DEFAULTS = {
  deepseek: {
    endpoint: 'https://api.deepseek.com/v1/chat/completions',
    model: 'deepseek-chat',
  },
  openai: {
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o',
  },
  qwen: {
    endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    model: 'qwen-plus',
  },
  custom: {
    endpoint: '',
    model: '',
  },
};

// Dimension display names
const DIMENSION_LABELS = {
  functional: '功能验证',
  boundary: '边界值',
  exception: '异常场景',
  compatibility: '兼容性',
  security: '安全性',
};

// Quality thresholds for self-review
const QUALITY_RULES = {
  minTitleLength: 8,
  minExpectedResultLength: 10,
  minStepsCount: 2,
  vaguePatterns: ['正常显示', '功能正常', '操作成功', '正常工作', '验证功能', '测试通过', '符合预期'],
  duplicateSimilarityThreshold: 0.7,
};

function getAIConfig() {
  const rows = db.prepare('SELECT config_key, config_value, encrypted FROM ai_config').all();
  const config = {};
  rows.forEach(row => {
    config[row.config_key] = row.config_value;
  });
  return config;
}

function updateAIConfig(updates, userId) {
  const allowed = ['model_provider', 'api_endpoint', 'api_key', 'model_name', 'temperature', 'max_tokens', 'daily_limit_per_user', 'monthly_token_budget', 'max_cases_per_request'];
  Object.entries(updates).forEach(([key, value]) => {
    if (allowed.includes(key)) {
      const encrypted = key === 'api_key' ? 1 : 0;
      db.prepare('INSERT OR REPLACE INTO ai_config (config_key, config_value, encrypted, description, updated_at, updated_by) VALUES (?, ?, ?, ?, datetime("now"), ?)')
        .run(key, String(value), encrypted, '', userId);
    }
  });
  db.save();
}

function checkQuota(userId) {
  const config = getAIConfig();
  const dailyLimit = parseInt(config.daily_limit_per_user) || 20;
  const monthlyBudget = parseInt(config.monthly_token_budget) || 500000;

  // Check daily limit
  const today = new Date().toISOString().slice(0, 10);
  const dailyUsage = db.prepare(
    "SELECT COUNT(*) as count FROM ai_generation_logs WHERE user_id = ? AND date(created_at) = ? AND status != 'failed'"
  ).get(userId, today);

  if (dailyUsage.count >= dailyLimit) {
    return { allowed: false, reason: `今日 AI 生成次数已达上限（${dailyLimit}次/天），请明天再试或联系管理员` };
  }

  // Check monthly token budget
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
  const monthlyUsage = db.prepare(
    'SELECT COALESCE(SUM(input_tokens + output_tokens), 0) as total_tokens FROM ai_generation_logs WHERE user_id = ? AND date(created_at) >= ? AND status = ?'
  ).get(userId, monthStart, 'completed');

  if (monthlyUsage.total_tokens >= monthlyBudget) {
    return { allowed: false, reason: '本月 AI 生成额度已用完，请联系管理员或下月重置' };
  }

  return {
    allowed: true,
    dailyUsed: dailyUsage.count,
    dailyLimit,
    monthlyTokensUsed: monthlyUsage.total_tokens,
    monthlyBudget,
  };
}

// ============================================================
// COVERAGE-DRIVEN MULTI-ROUND GENERATION SYSTEM
// ============================================================

function getSystemPrompt() {
  return `你是一位资深 QA 测试工程师，擅长根据功能描述设计结构化的测试用例。

## 输出要求
1. 严格按照 JSON 数组格式输出，不要包含任何其他文字
2. 每条用例必须包含：title, precondition, steps, expected_result, priority, dimension
3. steps 必须是有序数组，每步是具体的操作动作
4. expected_result 必须是可观测、可验证的明确结果（不能是"正常显示"、"功能正常"等空洞表述）
5. 优先级规则：核心功能主路径→P0，重要边界/异常→P1，次要场景→P2，补充场景→P3

## 测试维度说明
- functional: 功能验证——验证功能按预期正常工作
- boundary: 边界值——验证输入/输出的边界条件
- exception: 异常场景——验证错误输入、网络异常、权限不足等
- compatibility: 兼容性——验证不同浏览器/设备/分辨率
- security: 安全性——验证 XSS/SQL 注入/越权/敏感信息泄露

## 质量标准
- 每个步骤只包含一个操作
- 预期结果必须具体（不是"正常显示"而是"显示欢迎页，用户名显示为XXX"）
- 边界值用例必须说明具体的边界值
- 异常场景必须说明具体的异常输入
- 不要生成重复或高度相似的用例

请仅输出 JSON 数组，不要输出任何解释文字。`;
}

// Dimension analysis prompt - identifies coverage dimensions for the feature
function buildDimensionAnalysisPrompt(description) {
  return `请分析以下功能描述，识别需要测试的覆盖维度和子场景。

功能描述：${description}

请输出 JSON 格式，结构如下：
{
  "dimensions": {
    "functional": ["具体功能场景1", "具体功能场景2"],
    "boundary": ["具体边界场景1", "具体边界场景2"],
    "exception": ["具体异常场景1", "具体异常场景2"],
    "security": ["具体安全场景1"],
    "compatibility": ["具体兼容场景1"]
  },
  "total_scenarios_estimate": 20
}

规则：
1. 只包含有实际测试意义的维度（如果功能不涉及安全，可以省略 security）
2. 每个子场景必须是具体的、可测试的（不是"验证功能正常"这种空洞描述）
3. total_scenarios_estimate 应该是所有维度子场景的总和
4. 优先覆盖核心功能路径，其次边界和异常

仅输出 JSON，不要任何解释文字。`;
}

// Coverage-driven generation prompt for a specific round
function buildRoundPrompt(description, dimensions, roundInfo) {
  const { round, targetDimensions, uncoveredScenarios, existingTitles } = roundInfo;

  const dimNames = targetDimensions.map(d => DIMENSION_LABELS[d] || d).join('、');
  const uncoveredList = uncoveredScenarios.join('\n- ');
  const existingTitlesList = existingTitles.length > 0
    ? `\n已有用例标题（请勿重复）：\n${existingTitles.map(t => `  - ${t}`).join('\n')}`
    : '';

  const roundLabel = round === 1 ? '第一轮' : `第 ${round} 轮（补充覆盖）`;
  const batchSize = round === 1 ? 8 : 5;

  return `请为以下功能生成 ${batchSize} 条测试用例（${roundLabel}）。

功能描述：${description}
本轮聚焦维度：${dimNames}
本轮需覆盖的场景：
- ${uncoveredList}
${existingTitlesList}

要求：
1. 每条用例必须覆盖上述场景之一，不要生成与已有用例重复或高度相似的用例
2. 预期结果必须具体可验证，不能是空洞表述
3. 每条用例标注 dimension 字段
4. 优先保证质量，宁可少生成也不要凑数

仅输出 JSON 数组。`;
}

// Self-review prompt - AI reviews its own generated cases for quality
function buildSelfReviewPrompt(cases) {
  const caseList = cases.map((c, i) =>
    `${i + 1}. [${c.ai_dimension}] ${c.title}\n   步骤: ${Array.isArray(c.steps) ? c.steps.join('→') : c.steps}\n   预期: ${c.expected_result}`
  ).join('\n');

  return `请审查以下 AI 生成的测试用例，识别需要过滤或改进的问题。

用例列表：
${caseList}

请输出 JSON 格式：
{
  "filtered_indices": [需要删除的用例序号列表],
  "improvements": [
    { "index": 用例序号, "field": "title/expected_result/steps", "improved": "改进后的内容" }
  ],
  "duplicate_pairs": [[序号1, 序号2]],
  "coverage_gaps": ["尚未覆盖的具体场景描述"]
}

审查标准：
1. 重复判定：两条用例测试本质相同场景（只是参数略有不同）→标记为重复，保留优先级更高的
2. 空洞判定：expected_result 包含"正常显示"、"功能正常"、"操作成功"等空洞表述→标记改进
3. 格式判定：steps 少于 2 步或过于模糊→标记改进
4. 覆盖判定：识别哪些场景还没有被覆盖

仅输出 JSON。`;
}

// Supplement prompt (for supplement mode - unchanged logic)
function buildSupplementPrompt(existingCases, dimensions, maxCount) {
  const dimensionNames = dimensions.map(d => DIMENSION_LABELS[d] || d).join('、');
  const casesSummary = existingCases.map((c, i) => `${i + 1}. ${c.title} (维度: ${c.ai_dimension || '未知'})`).join('\n');
  return `以下是已有测试用例：
${casesSummary}

请分析以上用例的覆盖情况，识别尚未覆盖的测试场景，生成 ${maxCount} 条补充用例。确保：
1. 不与已有用例重复
2. 聚焦遗漏的边界、异常、逆向场景
3. 每条用例标注属于哪个遗漏维度
4. 测试维度参考：${dimensionNames}`;
}

async function callLLM(messages, config, onChunk) {
  const endpoint = config.api_endpoint || PROVIDER_DEFAULTS[config.model_provider]?.endpoint;
  const modelName = config.model_name || PROVIDER_DEFAULTS[config.model_provider]?.model;
  const temperature = parseFloat(config.temperature) || 0.3;
  const maxTokens = parseInt(config.max_tokens) || 4096;

  if (!endpoint || !config.api_key) {
    throw new Error('AI 服务未配置，请先在 AI 配置中设置 API Key 和端点');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.api_key}`,
    },
    body: JSON.stringify({
      model: modelName,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`AI 服务返回错误 (${response.status}): ${errBody.slice(0, 200)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullContent = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed === 'data: [DONE]') continue;
      if (!trimmed.startsWith('data: ')) continue;

      try {
        const json = JSON.parse(trimmed.slice(6));
        const content = json.choices?.[0]?.delta?.content || '';
        if (content) {
          fullContent += content;
          if (onChunk) onChunk(content, fullContent);
        }
      } catch (e) {
        // Skip malformed chunks
      }
    }
  }

  return fullContent;
}

// Non-streaming LLM call (for dimension analysis and self-review - smaller, faster calls)
async function callLLMSync(messages, config) {
  const endpoint = config.api_endpoint || PROVIDER_DEFAULTS[config.model_provider]?.endpoint;
  const modelName = config.model_name || PROVIDER_DEFAULTS[config.model_provider]?.model;
  const temperature = parseFloat(config.temperature) || 0.3;
  const maxTokens = parseInt(config.max_tokens) || 2048;

  if (!endpoint || !config.api_key) {
    throw new Error('AI 服务未配置');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.api_key}`,
    },
    body: JSON.stringify({
      model: modelName,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`AI 服务返回错误 (${response.status}): ${errBody.slice(0, 200)}`);
  }

  const json = await response.json();
  return json.choices?.[0]?.message?.content || '';
}

function parseAICases(content) {
  let jsonStr = content.trim();

  // Remove markdown code block if present
  const codeBlockMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    jsonStr = codeBlockMatch[1].trim();
  }

  // Try to find array
  const arrayMatch = jsonStr.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    jsonStr = arrayMatch[0];
  }

  try {
    const cases = JSON.parse(jsonStr);
    if (!Array.isArray(cases)) return [];

    return cases.filter(c => c.title && c.steps && c.expected_result).map(c => ({
      title: String(c.title || '').slice(0, 100),
      precondition: String(c.precondition || '').slice(0, 500),
      steps: Array.isArray(c.steps) ? c.steps.map(s => String(s)) : [String(c.steps || '')],
      expected_result: String(c.expected_result || '').slice(0, 500),
      priority: ['P0', 'P1', 'P2', 'P3'].includes(c.priority) ? c.priority : 'P2',
      ai_dimension: c.dimension || 'functional',
      tags: 'AI生成,' + (DIMENSION_LABELS[c.dimension] || c.dimension || '功能验证'),
      ai_generated: true,
    }));
  } catch (e) {
    console.error('Failed to parse AI response:', e.message, 'Content:', content.slice(0, 200));
    return [];
  }
}

// Parse dimension analysis response
function parseDimensionAnalysis(content) {
  let jsonStr = content.trim();
  const codeBlockMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) jsonStr = codeBlockMatch[1].trim();

  const objMatch = jsonStr.match(/\{[\s\S]*\}/);
  if (objMatch) jsonStr = objMatch[0];

  try {
    const parsed = JSON.parse(jsonStr);
    const dimensions = parsed.dimensions || {};
    const estimate = parsed.total_scenarios_estimate || 0;

    // Flatten scenarios into a coverage map
    const coverageMap = {};
    Object.entries(dimensions).forEach(([dim, scenarios]) => {
      if (Array.isArray(scenarios)) {
        coverageMap[dim] = scenarios.map(s => ({
          description: s,
          covered: false,
        }));
      }
    });

    return { dimensions, estimate, coverageMap };
  } catch (e) {
    console.error('Failed to parse dimension analysis:', e.message);
    // Fallback: create basic coverage map from selected dimensions
    return null;
  }
}

// Parse self-review response
function parseSelfReview(content) {
  let jsonStr = content.trim();
  const codeBlockMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) jsonStr = codeBlockMatch[1].trim();

  const objMatch = jsonStr.match(/\{[\s\S]*\}/);
  if (objMatch) jsonStr = objMatch[0];

  try {
    return JSON.parse(jsonStr);
  } catch (e) {
    console.error('Failed to parse self-review:', e.message);
    return { filtered_indices: [], improvements: [], duplicate_pairs: [], coverage_gaps: [] };
  }
}

// Compute title similarity (simple word overlap ratio)
function titleSimilarity(a, b) {
  const wordsA = a.toLowerCase().split(/[\s,，、]+/).filter(w => w.length > 1);
  const wordsB = b.toLowerCase().split(/[\s,，、]+/).filter(w => w.length > 1);
  if (wordsA.length === 0 || wordsB.length === 0) return 0;
  const overlap = wordsA.filter(w => wordsB.includes(w)).length;
  return overlap / Math.max(wordsA.length, wordsB.length);
}

// Local quality filter (fast, no AI call needed)
// existingCases: optional array of already-accepted cases to check duplicates against
function localQualityFilter(cases, existingCases = []) {
  const filtered = [];
  const filteredOut = [];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    let reason = null;

    // Check vague expected_result
    const isVague = QUALITY_RULES.vaguePatterns.some(p =>
      c.expected_result.includes(p) && c.expected_result.length < 30
    );
    if (isVague) reason = '预期结果空洞';

    // Check minimum steps
    if (Array.isArray(c.steps) && c.steps.length < QUALITY_RULES.minStepsCount) {
      reason = '步骤过少';
    }

    // Check title length
    if (c.title.length < QUALITY_RULES.minTitleLength) {
      reason = '标题过短';
    }

    // Check for duplicates against existing cases (not against each other in this batch)
    const isDuplicate = existingCases.some(existing =>
      titleSimilarity(existing.title, c.title) >= QUALITY_RULES.duplicateSimilarityThreshold
    );
    if (isDuplicate) reason = '与已有用例重复';

    if (reason) {
      filteredOut.push({ index: i, case: c, reason });
    } else {
      filtered.push(c);
    }
  }

  return { accepted: filtered, rejected: filteredOut };
}

// Mark coverage based on generated cases
function updateCoverageMap(coverageMap, cases) {
  const updated = { ...coverageMap };

  Object.entries(updated).forEach(([dim, scenarios]) => {
    scenarios.forEach(scenario => {
      // Check if any generated case covers this scenario
      const isCovered = cases.some(c => {
        if (c.ai_dimension !== dim) return false;
        // Simple keyword matching - case title or description contains scenario keywords
        const scenarioWords = scenario.description.toLowerCase().split(/[\s,，、]+/).filter(w => w.length > 1);
        const caseWords = c.title.toLowerCase().split(/[\s,，、]+/).filter(w => w.length > 1);
        const overlap = scenarioWords.filter(w => caseWords.includes(w)).length;
        return overlap >= Math.ceil(scenarioWords.length * 0.5); // At least 50% overlap
      });
      if (isCovered) scenario.covered = true;
    });
  });

  return updated;
}

// Get uncovered scenarios for next round
function getUncoveredScenarios(coverageMap, targetDimensions) {
  const uncovered = [];

  targetDimensions.forEach(dim => {
    const scenarios = coverageMap[dim] || [];
    scenarios.forEach(scenario => {
      if (!scenario.covered) {
        uncovered.push(`[${DIMENSION_LABELS[dim] || dim}] ${scenario.description}`);
      }
    });
  });

  return uncovered;
}

// Check if coverage is complete
function isCoverageComplete(coverageMap, targetDimensions) {
  return targetDimensions.every(dim => {
    const scenarios = coverageMap[dim] || [];
    return scenarios.every(s => s.covered);
  });
}

// ============================================================
// MULTI-ROUND GENERATION ENGINE
// ============================================================

async function coverageDrivenGenerate(description, dimensions, config, sendSSE, projectId = null, templateIds = {}, kbContext = '') {
  const MAX_ROUNDS = 4; // Maximum rounds to prevent infinite loops
  const MAX_TOTAL_CASES = 30; // Soft ceiling - stop if we hit this even if not fully covered

  let allCases = [];
  let coverageMap = null;
  let round = 0;
  let totalTokensUsed = 0;

  // ---- Phase 1: Dimension Analysis ----
  sendSSE('phase', { phase: 'analysis', message: '分析功能覆盖维度...' });

  const analysisPrompt = resolveDimensionAnalysisPrompt(projectId, templateIds.dimension_analysis, description, kbContext);
  const analysisContent = await callLLMSync(
    [{ role: 'system', content: '你是一位资深 QA 工程师，擅长分析功能测试覆盖维度。仅输出 JSON。' },
     { role: 'user', content: analysisPrompt }],
    config
  );

  const analysis = parseDimensionAnalysis(analysisContent);

  if (analysis && analysis.coverageMap) {
    coverageMap = analysis.coverageMap;
    // Only keep dimensions that user selected
    Object.keys(coverageMap).forEach(dim => {
      if (!dimensions.includes(dim)) delete coverageMap[dim];
    });

    const dimSummary = {};
    Object.entries(coverageMap).forEach(([dim, scenarios]) => {
      dimSummary[dim] = { total: scenarios.length, label: DIMENSION_LABELS[dim] || dim };
    });

    sendSSE('dimension', {
      dimensions: dimSummary,
      estimate: analysis.estimate,
      message: `识别到 ${Object.values(coverageMap).flat().length} 个测试场景`,
    });
  } else {
    // Fallback: create basic coverage from selected dimensions
    coverageMap = {};
    dimensions.forEach(dim => {
      coverageMap[dim] = [
        { description: `${DIMENSION_LABELS[dim] || dim}基本场景`, covered: false },
        { description: `${DIMENSION_LABELS[dim] || dim}扩展场景`, covered: false },
      ];
    });
    sendSSE('dimension', {
      dimensions: Object.fromEntries(dimensions.map(d => [d, { total: 2, label: DIMENSION_LABELS[d] || d }])),
      estimate: dimensions.length * 2,
      message: '使用基础覆盖维度',
    });
  }

  // ---- Phase 2+: Multi-round Generation ----
  while (round < MAX_ROUNDS && allCases.length < MAX_TOTAL_CASES) {
    round++;

    const uncovered = getUncoveredScenarios(coverageMap, dimensions);

    // If all covered, we're done
    if (uncovered.length === 0 && round > 1) {
      sendSSE('coverage_complete', {
        round,
        total_cases: allCases.length,
        message: '所有维度场景已覆盖完整',
      });
      break;
    }

    // Determine which dimensions to focus on this round
    const uncoveredDims = dimensions.filter(dim => {
      const scenarios = coverageMap[dim] || [];
      return scenarios.some(s => !s.covered);
    });

    // If all dimensions are covered in round 1 analysis but we haven't generated yet,
    // still generate round 1 for all dimensions
    const targetDims = round === 1 ? dimensions : uncoveredDims;

    sendSSE('round_start', {
      round,
      target_dimensions: targetDims.map(d => DIMENSION_LABELS[d] || d),
      uncovered_count: uncovered.length,
      existing_count: allCases.length,
      message: `第 ${round} 轮生成：聚焦 ${targetDims.map(d => DIMENSION_LABELS[d] || d).join('、')}`,
    });

    // Build prompt for this round
    const roundPrompt = resolveRoundPrompt(projectId, templateIds.round_generation, description, targetDims, {
      round,
      targetDimensions: targetDims,
      uncoveredScenarios: uncovered.length > 0 ? uncovered : ['全面覆盖各维度基本场景'],
      existingTitles: allCases.map(c => c.title),
    }, kbContext);

    const systemPrompt = resolveSystemPrompt(projectId, templateIds.system, kbContext);
    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: roundPrompt },
    ];

    // Stream this round's generation
    sendSSE('phase', { phase: 'generating', round, message: `第 ${round} 轮生成中...` });

    const fullContent = await callLLM(messages, config, (chunk, accumulated) => {
      const parsed = parseAICases(accumulated);
      sendSSE('progress', {
        round,
        partial_count: parsed.length,
        total_count: allCases.length + parsed.length,
        text_preview: chunk.slice(0, 50),
      });
    });

    const roundCases = parseAICases(fullContent);

    if (roundCases.length === 0) {
      sendSSE('round_complete', {
        round,
        generated: 0,
        accepted: 0,
        rejected: 0,
        message: `第 ${round} 轮未能生成有效用例，停止生成`,
      });
      break;
    }

    // ---- Phase: Local Quality Filter ----
    sendSSE('phase', { phase: 'filtering', round, message: `第 ${round} 轮质量过滤...` });

    // Only filter the new roundCases, compare duplicates against allCases
    const filterResult = localQualityFilter(roundCases, allCases);
    const acceptedNewCases = filterResult.accepted;
    const rejectedInfo = filterResult.rejected.map(r => ({
      title: r.case.title,
      reason: r.reason,
    }));

    sendSSE('review', {
      round,
      generated: roundCases.length,
      accepted: acceptedNewCases.length,
      rejected: rejectedInfo.length,
      rejected_details: rejectedInfo,
      message: `过滤 ${rejectedInfo.length} 条：${rejectedInfo.map(r => r.reason).join('、')}`,
    });

    // ---- Phase: AI Self-Review (only if enough cases) ----
    if (acceptedNewCases.length >= 3) {
      sendSSE('phase', { phase: 'self_review', round, message: `第 ${round} 轮自审去重...` });

      const reviewPrompt = resolveSelfReviewPrompt(projectId, templateIds.self_review, acceptedNewCases);
      const reviewContent = await callLLMSync(
        [{ role: 'system', content: '你是一位 QA 审查专家，负责审核测试用例质量。仅输出 JSON。' },
         { role: 'user', content: reviewPrompt }],
        config
      );

      const review = parseSelfReview(reviewContent);

      // Apply improvements
      if (review.improvements && review.improvements.length > 0) {
        review.improvements.forEach(imp => {
          const idx = imp.index - 1; // Convert 1-based to 0-based
          if (idx >= 0 && idx < acceptedNewCases.length) {
            if (imp.field === 'expected_result') {
              acceptedNewCases[idx].expected_result = imp.improved;
            } else if (imp.field === 'title') {
              acceptedNewCases[idx].title = imp.improved.slice(0, 100);
            } else if (imp.field === 'steps' && Array.isArray(imp.improved)) {
              acceptedNewCases[idx].steps = imp.improved.map(s => String(s));
            }
          }
        });
      }

      // Remove duplicates identified by AI
      if (review.duplicate_pairs && review.duplicate_pairs.length > 0) {
        const toRemove = new Set();
        review.duplicate_pairs.forEach(pair => {
          // Keep the one with higher priority
          const a = acceptedNewCases[pair[0] - 1];
          const b = acceptedNewCases[pair[1] - 1];
          if (a && b) {
            const priorityOrder = { P0: 0, P1: 1, P2: 2, P3: 3 };
            if (priorityOrder[a.priority] <= priorityOrder[b.priority]) {
              toRemove.add(pair[1] - 1);
            } else {
              toRemove.add(pair[0] - 1);
            }
          }
        });
        toRemove.forEach(idx => {
          if (idx >= 0 && idx < acceptedNewCases.length) {
            acceptedNewCases[idx] = null;
          }
        });
        // Remove nulls
        const beforeRemove = acceptedNewCases.length;
        for (let i = acceptedNewCases.length - 1; i >= 0; i--) {
          if (acceptedNewCases[i] === null) acceptedNewCases.splice(i, 1);
        }
        const aiRemovedCount = beforeRemove - acceptedNewCases.length;
        if (aiRemovedCount > 0) {
          sendSSE('review', {
            round,
            ai_duplicates_removed: aiRemovedCount,
            message: `AI 自审去除 ${aiRemovedCount} 条重复用例`,
          });
        }
      }

      // Add coverage gaps to coverageMap
      if (review.coverage_gaps && review.coverage_gaps.length > 0) {
        review.coverage_gaps.forEach(gap => {
          // Try to match gap to a dimension
          const matchedDim = dimensions.find(dim =>
            gap.toLowerCase().includes(DIMENSION_LABELS[dim]?.toLowerCase() || dim)
          ) || 'functional';
          if (!coverageMap[matchedDim]) coverageMap[matchedDim] = [];
          coverageMap[matchedDim].push({
            description: gap,
            covered: false,
          });
        });
      }
    }

    // Update coverage map with accepted cases
    coverageMap = updateCoverageMap(coverageMap, acceptedNewCases);

    // Add to all cases
    allCases = [...allCases, ...acceptedNewCases];

    // Send each accepted case as a separate event
    acceptedNewCases.forEach((c, idx) => {
      sendSSE('case', {
        index: allCases.length - acceptedNewCases.length + idx + 1,
        case: c,
        round,
      });
    });

    // Send round completion
    const coverageStatus = {};
    Object.entries(coverageMap).forEach(([dim, scenarios]) => {
      const coveredCount = scenarios.filter(s => s.covered).length;
      coverageStatus[dim] = {
        label: DIMENSION_LABELS[dim] || dim,
        total: scenarios.length,
        covered: coveredCount,
        percentage: scenarios.length > 0 ? Math.round(coveredCount / scenarios.length * 100) : 100,
      };
    });

    sendSSE('round_complete', {
      round,
      generated: roundCases.length,
      accepted: acceptedNewCases.length,
      rejected: rejectedInfo.length,
      total_cases: allCases.length,
      coverage: coverageStatus,
      message: `第 ${round} 轮完成：新增 ${acceptedNewCases.length} 条，总计 ${allCases.length} 条`,
    });

    // Check if coverage is complete
    if (isCoverageComplete(coverageMap, dimensions)) {
      sendSSE('coverage_complete', {
        round,
        total_cases: allCases.length,
        coverage: coverageStatus,
        message: '🎉 所有维度场景覆盖完整！',
      });
      break;
    }
  }

  // ---- Final: Generation Complete ----
  const finalCoverage = {};
  Object.entries(coverageMap || {}).forEach(([dim, scenarios]) => {
    const coveredCount = (scenarios || []).filter(s => s.covered).length;
    finalCoverage[dim] = {
      label: DIMENSION_LABELS[dim] || dim,
      total: (scenarios || []).length,
      covered: coveredCount,
      percentage: (scenarios || []).length > 0 ? Math.round(coveredCount / (scenarios || []).length * 100) : 100,
    };
  });

  return { cases: allCases, coverage: finalCoverage, rounds: round };
}

function getStats(projectId) {
  const totalGenerations = db.prepare(
    "SELECT COUNT(*) as count FROM ai_generation_logs WHERE project_id = ?"
  ).get(projectId)?.count || 0;

  const totalCasesGenerated = db.prepare(
    "SELECT COALESCE(SUM(actual_count), 0) as total FROM ai_generation_logs WHERE project_id = ? AND status = 'completed'"
  ).get(projectId)?.total || 0;

  const totalCasesAdopted = db.prepare(
    "SELECT COALESCE(SUM(adopted_count), 0) as total FROM ai_generation_logs WHERE project_id = ? AND status = 'completed'"
  ).get(projectId)?.total || 0;

  const adoptionRate = totalCasesGenerated > 0 ? (totalCasesAdopted / totalCasesGenerated).toFixed(3) : 0;

  const totalInputTokens = db.prepare(
    "SELECT COALESCE(SUM(input_tokens), 0) as total FROM ai_generation_logs WHERE project_id = ? AND status = 'completed'"
  ).get(projectId)?.total || 0;

  const totalOutputTokens = db.prepare(
    "SELECT COALESCE(SUM(output_tokens), 0) as total FROM ai_generation_logs WHERE project_id = ? AND status = 'completed'"
  ).get(projectId)?.total || 0;

  // By dimension from test_cases
  const byDimension = {};
  const dimensionRows = db.prepare(
    "SELECT ai_dimension, COUNT(*) as count FROM test_cases WHERE project_id = ? AND ai_generated = 1 GROUP BY ai_dimension"
  ).all(projectId);
  dimensionRows.forEach(row => {
    if (row.ai_dimension) byDimension[row.ai_dimension] = row.count;
  });

  // By user
  const byUser = db.prepare(
    `SELECT l.user_id, u.display_name, COUNT(l.id) as generations,
            COALESCE(SUM(l.adopted_count), 0) as adopted,
            COALESCE(SUM(l.input_tokens + l.output_tokens), 0) as tokens_used
     FROM ai_generation_logs l
     LEFT JOIN users u ON l.user_id = u.id
     WHERE l.project_id = ? AND l.status = 'completed'
     GROUP BY l.user_id
     ORDER BY generations DESC`
  ).all(projectId);

  return {
    total_generations: totalGenerations,
    total_cases_generated: totalCasesGenerated,
    total_cases_adopted: totalCasesAdopted,
    adoption_rate: parseFloat(adoptionRate),
    total_input_tokens: totalInputTokens,
    total_output_tokens: totalOutputTokens,
    by_dimension: byDimension,
    by_user: byUser,
  };
}

async function testConnection(config) {
  const endpoint = config.api_endpoint || PROVIDER_DEFAULTS[config.model_provider]?.endpoint;
  const modelName = config.model_name || PROVIDER_DEFAULTS[config.model_provider]?.model;

  if (!endpoint || !config.api_key) {
    return { success: false, error: '请先配置 API Endpoint 和 API Key' };
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${config.api_key}`,
      },
      body: JSON.stringify({
        model: modelName,
        messages: [{ role: 'user', content: '你好' }],
        max_tokens: 10,
      }),
    });

    if (response.ok) {
      return { success: true };
    } else {
      const errBody = await response.text();
      return { success: false, error: `HTTP ${response.status}: ${errBody.slice(0, 100)}` };
    }
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// ============================================================
// PROMPT TEMPLATE RENDERING ENGINE
// ============================================================

/**
 * Extract variable names from template content
 */
function extractVariables(content) {
  const matches = content.match(/\{\{(\w+)\}\}/g) || [];
  return [...new Set(matches.map(m => m.replace(/^\{\{|\}\}$/g, '')))];
}

/**
 * Render a template by replacing {{variables}} with actual values
 * @param {string} template - Template content with {{var}} placeholders
 * @param {object} variables - Map of variable names to values
 * @returns {string} Rendered prompt
 */
function renderTemplate(template, variables) {
  return template.replace(/\{\{(\w+)\}\}/g, (match, varName) => {
    const value = variables[varName];
    if (value === undefined || value === null) return '';
    // Truncate kb_context to prevent token overflow
    if (varName === 'kb_context' && typeof value === 'string' && value.length > 4000) {
      return value.slice(0, 4000) + '\n...(内容已截断)';
    }
    return String(value);
  });
}

/**
 * Get the template to use for a given type, respecting user preference and defaults
 * @param {number} projectId
 * @param {string} type - Template type
 * @param {number|null} specifiedId - User-specified template ID (from generate request)
 * @returns {object|null} Template row { id, content, variables } or null
 */
function getTemplate(projectId, type, specifiedId = null) {
  // If user specified a template ID, use it directly
  if (specifiedId) {
    const tpl = db.prepare(
      'SELECT * FROM ai_prompt_templates WHERE id = ? AND (project_id = ? OR project_id = 0)'
    ).get(specifiedId, projectId);
    if (tpl) return tpl;
  }

  // Find project-level default template
  const projectDefault = db.prepare(
    'SELECT * FROM ai_prompt_templates WHERE project_id = ? AND type = ? AND is_default = 1 LIMIT 1'
  ).get(projectId, type);
  if (projectDefault) return projectDefault;

  // Fallback to system default template
  const systemDefault = db.prepare(
    'SELECT * FROM ai_prompt_templates WHERE project_id = 0 AND type = ? AND is_default = 1 LIMIT 1'
  ).get(type);
  return systemDefault || null;
}

/**
 * Resolve system prompt - use template if available, otherwise use hardcoded
 */
function resolveSystemPrompt(projectId, templateId, kbContext) {
  const template = getTemplate(projectId, 'system', templateId);
  if (template) {
    const tplVars = JSON.parse(template.variables || '[]');
    const variables = {};
    if (tplVars.includes('kb_context')) variables.kb_context = kbContext || '';
    return renderTemplate(template.content, variables);
  }
  // Fallback to hardcoded
  if (kbContext) {
    return getSystemPrompt().replace('{{kb_context}}', kbContext);
  }
  return getSystemPrompt();
}

/**
 * Resolve dimension analysis prompt
 */
function resolveDimensionAnalysisPrompt(projectId, templateId, description, kbContext) {
  const template = getTemplate(projectId, 'dimension_analysis', templateId);
  if (template) {
    const tplVars = JSON.parse(template.variables || '[]');
    const variables = { description };
    if (tplVars.includes('kb_context')) variables.kb_context = kbContext || '';
    return renderTemplate(template.content, variables);
  }
  // Fallback to hardcoded with kb_context injection
  if (kbContext) {
    return buildDimensionAnalysisPrompt(description) + `\n\n业务知识参考：\n${kbContext}`;
  }
  return buildDimensionAnalysisPrompt(description);
}

/**
 * Resolve round generation prompt
 */
function resolveRoundPrompt(projectId, templateId, description, dimensions, roundInfo, kbContext) {
  const { round, targetDimensions, uncoveredScenarios, existingTitles } = roundInfo;
  const template = getTemplate(projectId, 'round_generation', templateId);

  const dimNames = targetDimensions.map(d => DIMENSION_LABELS[d] || d).join('、');
  const uncoveredList = uncoveredScenarios.length > 0
    ? uncoveredScenarios.map(s => `- ${s}`).join('\n')
    : '- 全面覆盖各维度基本场景';
  const existingTitlesList = existingTitles.length > 0
    ? existingTitles.map(t => `  - ${t}`).join('\n')
    : '（暂无已有用例）';
  const batchSize = round === 1 ? 8 : 5;
  const roundLabel = round === 1 ? '第一轮' : `第 ${round} 轮（补充覆盖）`;

  if (template) {
    const tplVars = JSON.parse(template.variables || '[]');
    const variables = {
      batch_size: String(batchSize),
      round: String(round),
      description,
      dimensions: targetDimensions.join(', '),
      dimension_labels: dimNames,
      uncovered_scenarios: uncoveredList,
      existing_titles: existingTitlesList,
    };
    if (tplVars.includes('kb_context')) variables.kb_context = kbContext || '';
    if (tplVars.includes('priority_hint')) variables.priority_hint = '';
    return renderTemplate(template.content, variables);
  }

  // Fallback to hardcoded
  return buildRoundPrompt(description, targetDims, roundInfo);
}

/**
 * Resolve self-review prompt
 */
function resolveSelfReviewPrompt(projectId, templateId, cases) {
  const caseList = cases.map((c, i) =>
    `${i + 1}. [${c.ai_dimension}] ${c.title}\n   步骤: ${Array.isArray(c.steps) ? c.steps.join('→') : c.steps}\n   预期: ${c.expected_result}`
  ).join('\n');

  const template = getTemplate(projectId, 'self_review', templateId);
  if (template) {
    const tplVars = JSON.parse(template.variables || '[]');
    const variables = { case_list: caseList };
    return renderTemplate(template.content, variables);
  }

  return buildSelfReviewPrompt(cases);
}

/**
 * Resolve supplement prompt
 */
function resolveSupplementPrompt(projectId, templateId, existingCases, dimensions, maxCount, kbContext) {
  const dimensionNames = dimensions.map(d => DIMENSION_LABELS[d] || d).join('、');
  const casesSummary = existingCases.map((c, i) => `${i + 1}. ${c.title} (维度: ${c.ai_dimension || '未知'})`).join('\n');

  const template = getTemplate(projectId, 'supplement', templateId);
  if (template) {
    const tplVars = JSON.parse(template.variables || '[]');
    const variables = {
      existing_cases: casesSummary,
      max_count: String(maxCount),
      dimension_labels: dimensionNames,
    };
    if (tplVars.includes('kb_context')) variables.kb_context = kbContext || '';
    return renderTemplate(template.content, variables);
  }

  return buildSupplementPrompt(existingCases, dimensions, maxCount);
}

module.exports = {
  getAIConfig,
  updateAIConfig,
  checkQuota,
  getSystemPrompt,
  buildDimensionAnalysisPrompt,
  buildRoundPrompt,
  buildSelfReviewPrompt,
  buildSupplementPrompt,
  buildUserPrompt: buildRoundPrompt, // backward compat
  // Template rendering engine
  extractVariables,
  renderTemplate,
  getTemplate,
  resolveSystemPrompt,
  resolveDimensionAnalysisPrompt,
  resolveRoundPrompt,
  resolveSelfReviewPrompt,
  resolveSupplementPrompt,
  // Core
  callLLM,
  callLLMSync,
  parseAICases,
  parseDimensionAnalysis,
  parseSelfReview,
  localQualityFilter,
  coverageDrivenGenerate,
  getStats,
  testConnection,
  PROVIDER_DEFAULTS,
  DIMENSION_LABELS,
  QUALITY_RULES,
};
