const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const multer = require('multer');
const path = require('path');

const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const suiteRoutes = require('./routes/suites');
const caseRoutes = require('./routes/cases');
const iterationRoutes = require('./routes/iterations');
const executionRoutes = require('./routes/execution');
const bugRoutes = require('./routes/bugs');
const reportRoutes = require('./routes/reports');
const userRoutes = require('./routes/users');
const aiRoutes = require('./routes/ai');
const promptTemplateRoutes = require('./routes/prompt-templates');
const kbConfigRoutes = require('./routes/kb-config');
const adminAiRoutes = require('./routes/admin-ai');
const emailRoutes = require('./routes/email');

const { initDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 3001;

// Multer setup for file uploads
const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Middleware
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());
app.use('/uploads', express.static(uploadDir));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/projects/:projectId/suites', suiteRoutes);
app.use('/api/projects/:projectId/cases', caseRoutes);
app.use('/api/cases', caseRoutes);
app.use('/api/projects/:projectId/iterations', iterationRoutes);
app.use('/api/iterations', iterationRoutes);
app.use('/api/iterations/:id/execution', executionRoutes);
app.use('/api/projects/:projectId/bugs', bugRoutes);
app.use('/api/bugs', bugRoutes);
app.use('/api/projects/:projectId/reports', reportRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/projects/:projectId/users', userRoutes);
app.use('/api/projects/:projectId/ai', aiRoutes);
app.use('/api/projects/:projectId/ai/templates', promptTemplateRoutes);
app.use('/api/projects/:projectId/ai/kb', kbConfigRoutes);
app.use('/api/admin/ai', adminAiRoutes);
app.use('/api/admin/smtp', emailRoutes);
app.use('/api/reports', emailRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', timestamp: new Date().toISOString() } });
});

// Debug endpoint
app.get('/api/debug/db', (req, res) => {
  const db = require('./db');
  try {
    const users = db.prepare('SELECT COUNT(*) as c FROM users').get();
    const cases = db.prepare('SELECT COUNT(*) as c FROM test_cases').get();
    const iters = db.prepare('SELECT COUNT(*) as c FROM iterations').get();
    const bugs = db.prepare('SELECT COUNT(*) as c FROM bugs').get();
    const suites = db.prepare('SELECT COUNT(*) as c FROM test_suites').get();
    const projects = db.prepare('SELECT COUNT(*) as c FROM projects').get();
    res.json({ success: true, data: { users: users.c, cases: cases.c, iterations: iters.c, bugs: bugs.c, suites: suites.c, projects: projects.c } });
  } catch(e) {
    res.json({ success: false, error: String(e) });
  }
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message, err.stack);
  res.status(500).json({ success: false, error: err.message || '服务器内部错误' });
});

// Initialize DB then start server
async function start() {
  try {
    await initDb();
    app.listen(PORT, () => {
      console.log(`TestFlow server running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();

module.exports = { app, upload };
