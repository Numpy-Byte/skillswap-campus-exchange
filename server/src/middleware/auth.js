const jwt = require('jsonwebtoken');
const db = require('../config/db');
const env = require('../config/env');

function signToken(user) {
  return jwt.sign({ sub: user.user_id, role: user.role, tv: user.token_version }, env.jwtSecret, { expiresIn: '24h' });
}
function setAuthCookie(res, token) {
  res.cookie('skillswap_token', token, { httpOnly: true, sameSite: 'lax', secure: env.nodeEnv === 'production', maxAge: 86400000, path: '/' });
}
function clearAuthCookie(res) { res.clearCookie('skillswap_token', { path: '/' }); }

async function requireAuth(req, res, next) {
  try {
    let token = req.cookies && req.cookies.skillswap_token;
    if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) token = req.headers.authorization.slice(7);
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    let payload;
    try { payload = jwt.verify(token, env.jwtSecret); } catch (_) { clearAuthCookie(res); return res.status(401).json({ error: 'Session invalid or expired.' }); }
    const user = (await db.query(
      `SELECT user_id, full_name, university_email, department, university, role, account_status, is_verified,
              credit_balance, completed_exchanges, last_active_at, token_version, member_since, notify_email, notify_in_app, show_department
       FROM users WHERE user_id = $1`, [payload.sub]
    )).rows[0];
    if (!user || user.token_version !== payload.tv) { clearAuthCookie(res); return res.status(401).json({ error: 'Session expired. Please log in again.' }); }
    if (user.account_status === 'suspended') { clearAuthCookie(res); return res.status(403).json({ error: 'Your account has been suspended.' }); }
    if (!user.is_verified) { clearAuthCookie(res); return res.status(403).json({ error: 'Please verify your university email.' }); }
    if (user.last_active_at && Date.now() - new Date(user.last_active_at).getTime() > env.sessionInactivityMinutes * 60000) {
      clearAuthCookie(res); return res.status(401).json({ error: 'Session expired due to inactivity.' });
    }
    await db.query(`UPDATE users SET last_active_at = NOW() WHERE user_id = $1`, [user.user_id]);
    req.user = user;
    next();
  } catch (err) { next(err); }
}

function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden: Administrator privileges required' });
  next();
}
module.exports = { signToken, setAuthCookie, clearAuthCookie, requireAuth, requireAdmin };
