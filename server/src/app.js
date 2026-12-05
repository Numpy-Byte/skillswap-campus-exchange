const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const authRoutes = require('./routes/auth.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const listingsRoutes = require('./routes/listings.routes');
const exchangesRoutes = require('./routes/exchanges.routes');
const profileRoutes = require('./routes/profile.routes');
const adminRoutes = require('./routes/admin.routes');
const earnRoutes = require('./routes/earn.routes');
const { uploadDir } = require('./middleware/upload');

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false });
app.use('/uploads', express.static(uploadDir));
app.use(express.static(path.join(__dirname, '../../client')));

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'SkillSwap API' }));
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/listings', listingsRoutes);
app.use('/api/exchanges', exchangesRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/earn', earnRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/*', (_req, res) => res.status(404).json({ error: 'API endpoint not found' }));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, '../../client/index.html')));

app.use((err, _req, res, _next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: 'File too large (max 10 MB).' });
  if (err && err.code === '23505') return res.status(409).json({ error: 'Duplicate or concurrent conflict detected.' });
  res.status(err.statusCode || 500).json({ error: err.message || 'Server error', ...(err.code ? { code: err.code } : {}) });
});
module.exports = app;
