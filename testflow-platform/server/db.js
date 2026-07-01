const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'testflow.db');

// Compatibility layer: wraps sql.js to provide better-sqlite3-like API
class BetterSqlite3Compat {
  constructor(sqliteDb) {
    this._db = sqliteDb;
  }

  prepare(sql) {
    const db = this._db;
    // Convert undefined to null for sql.js compatibility (better-sqlite3 does this automatically)
    const sanitizeParams = (params) => params.map(p => p === undefined ? null : p);
    return {
      get(...params) {
        const safeParams = sanitizeParams(params);
        const stmt = db.prepare(sql);
        if (safeParams.length > 0) stmt.bind(safeParams);
        let result = undefined;
        if (stmt.step()) {
          result = stmt.getAsObject();
        }
        stmt.free();
        return result;
      },
      all(...params) {
        const safeParams = sanitizeParams(params);
        const stmt = db.prepare(sql);
        if (safeParams.length > 0) stmt.bind(safeParams);
        const results = [];
        while (stmt.step()) {
          results.push(stmt.getAsObject());
        }
        stmt.free();
        return results;
      },
      run(...params) {
        const safeParams = sanitizeParams(params);
        const stmt = db.prepare(sql);
        if (safeParams.length > 0) stmt.bind(safeParams);
        stmt.step();
        const result = {
          lastInsertRowid: db.exec('SELECT last_insert_rowid()')[0]?.values?.[0]?.[0] ?? 0,
          changes: db.getRowsModified(),
        };
        stmt.free();
        return result;
      },
    };
  }

  exec(sql) {
    // sql.js's native exec handles multiple statements
    // but for DDL/multi-statement, split and run each
    const statements = sql.split(';').map(s => s.trim()).filter(s => s.length > 0);
    for (const stmt of statements) {
      this._db.run(stmt);
    }
  }

  transaction(fn) {
    return (...args) => {
      this._db.run('BEGIN TRANSACTION');
      try {
        const result = fn(...args);
        this._db.run('COMMIT');
        return result;
      } catch (err) {
        this._db.run('ROLLBACK');
        throw err;
      }
    };
  }

  // Save to disk
  save() {
    const data = this._db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }

  close() {
    this.save();
    this._db.close();
  }
}

function createSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      display_name TEXT NOT NULL,
      email TEXT,
      role TEXT DEFAULT 'member',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER NOT NULL REFERENCES reports(id),
      sender_id INTEGER NOT NULL REFERENCES users(id),
      recipients TEXT NOT NULL,
      subject TEXT NOT NULL,
      custom_note TEXT,
      status TEXT DEFAULT 'sent',
      error_message TEXT,
      sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      key TEXT UNIQUE NOT NULL,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS test_suites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      parent_id INTEGER REFERENCES test_suites(id),
      name TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      path TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS test_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_number TEXT UNIQUE NOT NULL,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      suite_id INTEGER REFERENCES test_suites(id),
      title TEXT NOT NULL,
      precondition TEXT,
      steps TEXT,
      expected_result TEXT NOT NULL,
      priority TEXT DEFAULT 'P2',
      tags TEXT,
      created_by INTEGER REFERENCES users(id),
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ai_generated INTEGER DEFAULT 0,
      ai_dimension TEXT DEFAULT NULL,
      ai_prompt_hash TEXT DEFAULT NULL
    );

    CREATE TABLE IF NOT EXISTS iterations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      name TEXT NOT NULL,
      version TEXT,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      description TEXT,
      status TEXT DEFAULT 'not_started',
      created_by INTEGER REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS iteration_cases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      iteration_id INTEGER NOT NULL REFERENCES iterations(id),
      case_id INTEGER NOT NULL REFERENCES test_cases(id),
      assignee_id INTEGER REFERENCES users(id),
      execution_status TEXT DEFAULT 'not_executed',
      execution_note TEXT,
      executed_at DATETIME,
      UNIQUE(iteration_id, case_id)
    );

    CREATE TABLE IF NOT EXISTS bugs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bug_number TEXT UNIQUE NOT NULL,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      iteration_id INTEGER REFERENCES iterations(id),
      case_id INTEGER REFERENCES test_cases(id),
      title TEXT NOT NULL,
      description TEXT,
      severity TEXT DEFAULT 'normal',
      priority TEXT DEFAULT 'medium',
      status TEXT DEFAULT 'new',
      assignee_id INTEGER REFERENCES users(id),
      created_by INTEGER REFERENCES users(id),
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS bug_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bug_id INTEGER NOT NULL REFERENCES bugs(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS bug_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bug_id INTEGER NOT NULL REFERENCES bugs(id),
      from_status TEXT,
      to_status TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id),
      iteration_id INTEGER REFERENCES iterations(id),
      conclusion TEXT,
      generated_by INTEGER REFERENCES users(id),
      generated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS ai_generation_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      project_id INTEGER NOT NULL,
      suite_id INTEGER,
      description TEXT NOT NULL,
      dimensions TEXT NOT NULL,
      max_count INTEGER NOT NULL,
      actual_count INTEGER,
      adopted_count INTEGER,
      model_provider TEXT NOT NULL,
      model_name TEXT NOT NULL,
      input_tokens INTEGER,
      output_tokens INTEGER,
      duration_ms INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      error_message TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id),
      FOREIGN KEY (project_id) REFERENCES projects(id)
    );

    CREATE TABLE IF NOT EXISTS ai_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      config_key TEXT NOT NULL UNIQUE,
      config_value TEXT NOT NULL,
      encrypted INTEGER DEFAULT 0,
      description TEXT,
      updated_at TEXT DEFAULT (datetime('now')),
      updated_by INTEGER,
      FOREIGN KEY (updated_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS ai_prompt_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      type TEXT NOT NULL,
      content TEXT NOT NULL,
      variables TEXT DEFAULT '[]',
      is_default INTEGER DEFAULT 0,
      sort_order INTEGER DEFAULT 0,
      created_by INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_kb_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      kb_id TEXT NOT NULL,
      kb_name TEXT NOT NULL,
      kb_type TEXT DEFAULT 'shared',
      enabled INTEGER DEFAULT 1,
      max_results INTEGER DEFAULT 3,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
      UNIQUE(project_id, kb_id)
    );
  `);
}

function seedData(db) {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (userCount > 0) return;

  const hashedPw = bcrypt.hashSync('123456', 10);

  // Users
  const insertUser = db.prepare('INSERT INTO users (username, password, display_name, email, role) VALUES (?, ?, ?, ?, ?)');
  insertUser.run('zhangsan', hashedPw, '张三', 'zhangsan@testflow.com', 'admin');
  insertUser.run('lisi', hashedPw, '李四', 'lisi@testflow.com', 'member');
  insertUser.run('wangwu', hashedPw, '王五', 'wangwu@testflow.com', 'member');
  insertUser.run('zhaoliu', hashedPw, '赵六', null, 'member');

  // Project
  db.prepare('INSERT INTO projects (name, key, description) VALUES (?, ?, ?)')
    .run('TestFlow演示项目', 'PROJ', 'TestFlow测试管理平台的演示项目');

  // Test suites
  db.prepare('INSERT INTO test_suites (project_id, parent_id, name, sort_order, path) VALUES (?, ?, ?, ?, ?)')
    .run(1, null, '用户模块', 0, '/1');
  db.prepare('INSERT INTO test_suites (project_id, parent_id, name, sort_order, path) VALUES (?, ?, ?, ?, ?)')
    .run(1, null, '订单模块', 1, '/2');
  db.prepare('INSERT INTO test_suites (project_id, parent_id, name, sort_order, path) VALUES (?, ?, ?, ?, ?)')
    .run(1, null, '商品模块', 2, '/3');
  db.prepare('INSERT INTO test_suites (project_id, parent_id, name, sort_order, path) VALUES (?, ?, ?, ?, ?)')
    .run(1, null, '后台管理', 3, '/4');

  // Test cases
  const insertCase = db.prepare(
    `INSERT INTO test_cases (case_number, project_id, suite_id, title, precondition, steps, expected_result, priority, tags, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const cases = [
    ['TC-PROJ-0001', 1, 1, '用户注册-正常流程', '无已注册账号', '["打开注册页面","输入用户名、密码、确认密码","点击注册按钮"]', '注册成功，跳转到登录页面', 'P1', '注册,正向', 1],
    ['TC-PROJ-0002', 1, 1, '用户注册-密码为空', '无已注册账号', '["打开注册页面","输入用户名","密码留空","点击注册按钮"]', '提示"密码不能为空"', 'P2', '注册,异常', 1],
    ['TC-PROJ-0003', 1, 1, '用户登录-正确凭证', '已注册账号', '["打开登录页面","输入正确的用户名和密码","点击登录按钮"]', '登录成功，跳转到首页', 'P0', '登录,正向', 1],
    ['TC-PROJ-0004', 1, 1, '用户登录-错误密码', '已注册账号', '["打开登录页面","输入用户名和错误密码","点击登录按钮"]', '提示"用户名或密码错误"', 'P1', '登录,异常', 2],
    ['TC-PROJ-0005', 1, 2, '创建订单-正常流程', '用户已登录，购物车有商品', '["进入购物车","选择商品","点击结算","确认订单信息","提交订单"]', '订单创建成功，显示订单号', 'P0', '订单,正向', 2],
    ['TC-PROJ-0006', 1, 2, '取消订单', '已创建未支付的订单', '["进入我的订单","选择未支付的订单","点击取消订单","确认取消"]', '订单状态变为已取消', 'P1', '订单,取消', 2],
    ['TC-PROJ-0007', 1, 3, '商品搜索-关键词匹配', '系统中有商品数据', '["进入首页","在搜索框输入关键词","点击搜索"]', '显示匹配的商品列表', 'P1', '搜索,正向', 3],
    ['TC-PROJ-0008', 1, 3, '商品详情页加载', '商品已存在', '["点击商品卡片","等待详情页加载完成"]', '正确显示商品名称、价格、图片、描述', 'P2', '商品,正向', 3],
    ['TC-PROJ-0009', 1, 4, '管理员创建用户', '已登录管理员账号', '["进入后台管理-用户管理","点击新增用户","填写用户信息","点击保存"]', '用户创建成功，列表中显示新用户', 'P1', '后台,用户管理', 4],
    ['TC-PROJ-0010', 1, 4, '系统参数配置', '已登录管理员账号', '["进入后台管理-系统设置","修改系统参数","点击保存"]', '参数保存成功，提示保存成功', 'P3', '后台,配置', 4],
  ];
  cases.forEach(c => insertCase.run(...c));

  // Iterations
  db.prepare(
    `INSERT INTO iterations (project_id, name, version, start_date, end_date, description, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(1, 'Sprint 12', 'v1.2.0', '2026-06-01', '2026-06-14', '第十二个迭代周期', 'in_progress', 1);
  db.prepare(
    `INSERT INTO iterations (project_id, name, version, start_date, end_date, description, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(1, 'Sprint 13', 'v1.3.0', '2026-06-15', '2026-06-28', '第十三个迭代周期', 'not_started', 1);

  // Iteration cases
  const insertIterCase = db.prepare(
    `INSERT INTO iteration_cases (iteration_id, case_id, assignee_id, execution_status, execution_note, executed_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  insertIterCase.run(1, 1, 2, 'passed', '测试通过，流程正常', '2026-06-05 10:30:00');
  insertIterCase.run(1, 2, 2, 'passed', '提示正常显示', '2026-06-05 10:45:00');
  insertIterCase.run(1, 3, 3, 'passed', '登录成功', '2026-06-06 09:00:00');
  insertIterCase.run(1, 4, 3, 'failed', '未提示密码错误，页面无响应', '2026-06-06 09:15:00');
  insertIterCase.run(1, 5, 2, 'passed', '订单创建成功', '2026-06-07 14:00:00');
  insertIterCase.run(1, 6, 3, 'not_executed', null, null);
  insertIterCase.run(1, 7, 2, 'passed', '搜索结果正确', '2026-06-08 11:00:00');
  insertIterCase.run(1, 8, 4, 'blocked', '详情页接口超时，无法测试', '2026-06-09 10:00:00');

  insertIterCase.run(2, 9, 3, 'not_executed', null, null);
  insertIterCase.run(2, 10, 4, 'not_executed', null, null);
  insertIterCase.run(2, 3, 2, 'not_executed', null, null);
  insertIterCase.run(2, 5, 2, 'not_executed', null, null);

  // Bugs
  const insertBug = db.prepare(
    `INSERT INTO bugs (bug_number, project_id, iteration_id, case_id, title, description, severity, priority, status, assignee_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insertBug.run('BUG-0001', 1, 1, 4, '登录错误密码时页面无响应', '输入错误的密码后点击登录，页面没有反应，没有错误提示', 'severe', 'high', 'fixing', 4, 2);
  insertBug.run('BUG-0002', 1, 1, 8, '商品详情页接口超时', '商品详情页加载时，后端接口响应超时超过30秒', 'fatal', 'high', 'confirmed', 4, 2);
  insertBug.run('BUG-0003', 1, 1, null, '订单列表分页显示异常', '当订单超过10条时，第二页数据显示为空', 'normal', 'medium', 'new', 3, 3);
  insertBug.run('BUG-0004', 1, 1, null, '用户头像上传失败', '上传PNG格式头像时提示格式不支持', 'tip', 'low', 'fixed', 4, 1);
  insertBug.run('BUG-0005', 1, null, null, '首页Banner图片显示错位', '在1920x1080分辨率下，Banner图片向右偏移20px', 'tip', 'low', 'closed', 3, 1);

  // Bug comments
  db.prepare('INSERT INTO bug_comments (bug_id, user_id, content) VALUES (?, ?, ?)').run(1, 2, '已复现，确实是密码验证接口未返回错误信息');
  db.prepare('INSERT INTO bug_comments (bug_id, user_id, content) VALUES (?, ?, ?)').run(1, 4, '定位到原因，正在修复中');
  db.prepare('INSERT INTO bug_comments (bug_id, user_id, content) VALUES (?, ?, ?)').run(2, 2, '接口响应时间过长，需要优化查询逻辑');
  db.prepare('INSERT INTO bug_comments (bug_id, user_id, content) VALUES (?, ?, ?)').run(3, 3, '仅在大数据量时出现');
  db.prepare('INSERT INTO bug_comments (bug_id, user_id, content) VALUES (?, ?, ?)').run(4, 4, '已修复，支持PNG和JPG格式');
  db.prepare('INSERT INTO bug_comments (bug_id, user_id, content) VALUES (?, ?, ?)').run(4, 1, '验证通过，已关闭');

  // Bug status history
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(1, null, 'new', 2);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(1, 'new', 'confirmed', 4);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(1, 'confirmed', 'fixing', 4);

  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(2, null, 'new', 2);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(2, 'new', 'confirmed', 4);

  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(3, null, 'new', 3);

  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(4, null, 'new', 1);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(4, 'new', 'fixing', 4);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(4, 'fixing', 'fixed', 4);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(4, 'fixed', 'verified', 1);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(4, 'verified', 'closed', 1);

  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(5, null, 'new', 1);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(5, 'new', 'fixed', 3);
  db.prepare('INSERT INTO bug_status_history (bug_id, from_status, to_status, user_id) VALUES (?, ?, ?, ?)').run(5, 'fixed', 'closed', 1);

  // AI Config defaults
  const aiConfigDefaults = [
    ['model_provider', 'deepseek', 0, '模型提供商'],
    ['api_endpoint', 'https://api.deepseek.com/v1/chat/completions', 0, 'API 地址'],
    ['api_key', '', 0, 'API 密钥'],
    ['model_name', 'deepseek-chat', 0, '模型名称'],
    ['temperature', '0.3', 0, '温度参数'],
    ['max_tokens', '4096', 0, '最大 Token'],
    ['daily_limit_per_user', '20', 0, '每用户每日上限'],
    ['monthly_token_budget', '500000', 0, '每用户每月 Token 预算'],
    ['max_cases_per_request', '50', 0, '单次最大生成数'],
  ];
  const insertConfig = db.prepare('INSERT OR IGNORE INTO ai_config (config_key, config_value, encrypted, description) VALUES (?, ?, ?, ?)');
  aiConfigDefaults.forEach(([key, value, encrypted, desc]) => insertConfig.run(key, value, encrypted, desc));
}

function runMigrations(db) {
  // Migration: Add email column to users table if it doesn't exist
  try {
    const columns = db.prepare("PRAGMA table_info(users)").all();
    const hasEmail = columns.some(col => col.name === 'email');
    if (!hasEmail) {
      db.exec('ALTER TABLE users ADD COLUMN email TEXT');
      // Update existing users with sample emails
      db.prepare('UPDATE users SET email = ? WHERE username = ?').run('zhangsan@testflow.com', 'zhangsan');
      db.prepare('UPDATE users SET email = ? WHERE username = ?').run('lisi@testflow.com', 'lisi');
      db.prepare('UPDATE users SET email = ? WHERE username = ?').run('wangwu@testflow.com', 'wangwu');
    }
  } catch (err) {
    console.log('Migration email column skipped (may already exist):', err.message);
  }

  // Migration: Add template_id, kb_ids, kb_chunks_count to ai_generation_logs
  try {
    const logCols = db.prepare("PRAGMA table_info(ai_generation_logs)").all();
    if (!logCols.some(col => col.name === 'template_id')) {
      db.exec('ALTER TABLE ai_generation_logs ADD COLUMN template_id INTEGER DEFAULT NULL');
    }
    if (!logCols.some(col => col.name === 'kb_ids')) {
      db.exec('ALTER TABLE ai_generation_logs ADD COLUMN kb_ids TEXT DEFAULT NULL');
    }
    if (!logCols.some(col => col.name === 'kb_chunks_count')) {
      db.exec('ALTER TABLE ai_generation_logs ADD COLUMN kb_chunks_count INTEGER DEFAULT 0');
    }
  } catch (err) {
    console.log('Migration ai_generation_logs columns skipped:', err.message);
  }

  // Migration: Seed system prompt templates if table is empty
  try {
    const templateCount = db.prepare('SELECT COUNT(*) as count FROM ai_prompt_templates WHERE project_id = 0').get().count;
    if (templateCount === 0) {
      seedPromptTemplates(db);
    }
  } catch (err) {
    console.log('Migration prompt templates seed skipped:', err.message);
  }
}

function seedPromptTemplates(db) {
  const insertTpl = db.prepare(
    `INSERT INTO ai_prompt_templates (project_id, name, description, type, content, variables, is_default, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // 1. System Prompt
  insertTpl.run(0, '默认 QA 工程师', '系统预置 | 适用于通用测试场景',
    'system',
    `你是一位资深 QA 测试工程师，擅长根据功能描述设计结构化的测试用例。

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

{{kb_context}}

请仅输出 JSON 数组，不要输出任何解释文字。`,
    JSON.stringify(['kb_context']), 1, 0);

  // 2. Dimension Analysis
  insertTpl.run(0, '默认维度分析', '系统预置 | 分析功能覆盖维度',
    'dimension_analysis',
    `请分析以下功能描述，识别需要测试的覆盖维度和子场景。

功能描述：{{description}}

{{kb_context}}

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

仅输出 JSON，不要任何解释文字。`,
    JSON.stringify(['description', 'kb_context']), 1, 1);

  // 3. Round Generation
  insertTpl.run(0, '默认分轮生成', '系统预置 | 覆盖率驱动的分轮生成策略',
    'round_generation',
    `请为以下功能生成 {{batch_size}} 条测试用例（第 {{round}} 轮）。

功能描述：{{description}}
本轮聚焦维度：{{dimension_labels}}
本轮需覆盖的场景：
{{uncovered_scenarios}}

已有用例标题（请勿重复）：
{{existing_titles}}

{{kb_context}}

要求：
1. 每条用例必须覆盖上述场景之一，不要生成与已有用例重复或高度相似的用例
2. 预期结果必须具体可验证，不能是空洞表述
3. 每条用例标注 dimension 字段
4. 优先保证质量，宁可少生成也不要凑数

仅输出 JSON 数组。`,
    JSON.stringify(['batch_size', 'round', 'description', 'dimension_labels', 'uncovered_scenarios', 'existing_titles', 'kb_context']), 1, 2);

  // 4. Self Review
  insertTpl.run(0, '默认 AI 自审', '系统预置 | AI 审查生成的用例质量',
    'self_review',
    `请审查以下 AI 生成的测试用例，识别需要过滤或改进的问题。

用例列表：
{{case_list}}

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

仅输出 JSON。`,
    JSON.stringify(['case_list']), 1, 3);

  // 5. Supplement
  insertTpl.run(0, '默认补充场景', '系统预置 | 分析遗漏场景生成补充用例',
    'supplement',
    `以下是已有测试用例：
{{existing_cases}}

请分析以上用例的覆盖情况，识别尚未覆盖的测试场景，生成 {{max_count}} 条补充用例。确保：
1. 不与已有用例重复
2. 聚焦遗漏的边界、异常、逆向场景
3. 每条用例标注属于哪个遗漏维度
4. 测试维度参考：{{dimension_labels}}

{{kb_context}}`,
    JSON.stringify(['existing_cases', 'max_count', 'dimension_labels', 'kb_context']), 1, 4);
}

// Initialize and export
let db = null;

async function initDb() {
  const SQL = await initSqlJs();

  let sqliteDb;
  // Try to load existing database from disk
  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    sqliteDb = new SQL.Database(buffer);
  } else {
    sqliteDb = new SQL.Database();
  }

  db = new BetterSqlite3Compat(sqliteDb);
  createSchema(db);
  runMigrations(db);
  seedData(db);
  db.save(); // Persist to disk

  // Auto-save every 30 seconds
  setInterval(() => {
    if (db) db.save();
  }, 30000);

  return db;
}

function getDb() {
  return db;
}

module.exports = new Proxy({}, {
  get(target, prop) {
    if (prop === 'then') return undefined; // Prevent Promise-like behavior
    if (prop === 'initDb') return initDb;
    if (prop === 'getDb') return getDb;
    // Forward all other property access to the actual db instance
    if (db && typeof db[prop] !== 'undefined') {
      return typeof db[prop] === 'function' ? db[prop].bind(db) : db[prop];
    }
    return undefined;
  }
});
