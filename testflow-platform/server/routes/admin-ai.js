const express = require('express');
const router = express.Router();
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { getAIConfig, updateAIConfig, testConnection, PROVIDER_DEFAULTS } = require('../ai-service');

// Admin middleware - only allow admin users
function adminMiddleware(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ success: false, error: '需要管理员权限' });
  }
  next();
}

// All admin AI routes require auth + admin
router.use(authMiddleware, adminMiddleware);

// GET /api/admin/ai/config - Get AI configuration
router.get('/config', (req, res) => {
  try {
    const config = getAIConfig();
    // Mask API key
    const apiKey = config.api_key || '';
    const maskedKey = apiKey.length > 8
      ? apiKey.slice(0, 4) + '****' + apiKey.slice(-4)
      : apiKey ? '****' : '';

    res.json({
      success: true,
      data: {
        model_provider: config.model_provider || 'deepseek',
        api_endpoint: config.api_endpoint || PROVIDER_DEFAULTS[config.model_provider]?.endpoint || '',
        api_key_set: !!apiKey,
        api_key_masked: maskedKey,
        model_name: config.model_name || PROVIDER_DEFAULTS[config.model_provider]?.model || '',
        temperature: parseFloat(config.temperature) || 0.3,
        max_tokens: parseInt(config.max_tokens) || 4096,
        daily_limit_per_user: parseInt(config.daily_limit_per_user) || 20,
        monthly_token_budget: parseInt(config.monthly_token_budget) || 500000,
        max_cases_per_request: parseInt(config.max_cases_per_request) || 50,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/admin/ai/config - Update AI configuration
router.put('/config', (req, res) => {
  try {
    const userId = req.user.id;
    // If api_key is masked or empty, don't update it
    const updates = { ...req.body };
    if (!updates.api_key || updates.api_key.includes('****')) {
      delete updates.api_key;
    }
    updateAIConfig(updates, userId);
    res.json({ success: true, data: { message: '配置已更新' } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/admin/ai/test-connection - Test AI service connection
router.post('/test-connection', async (req, res) => {
  try {
    const config = getAIConfig();
    // Allow overriding config with request body for testing before save
    const testConfig = {
      ...config,
      ...(req.body.api_key && !req.body.api_key.includes('****') ? { api_key: req.body.api_key } : {}),
      ...(req.body.api_endpoint ? { api_endpoint: req.body.api_endpoint } : {}),
      ...(req.body.model_provider ? { model_provider: req.body.model_provider } : {}),
      ...(req.body.model_name ? { model_name: req.body.model_name } : {}),
    };
    const result = await testConnection(testConfig);
    res.json({ success: result.success, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
