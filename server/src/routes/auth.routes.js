const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../config/db');
const env = require('../config/env');
const { signToken, setAuthCookie, clearAuthCookie, requireAuth } = require('../middleware/auth');
const { isValidEmail, isStrongPassword, sanitizeText } = require('../middleware/validate');
const { grantWelcomeBonus } = require('../services/creditService');
const { getSetting } = require('../services/settingsService');
const { sendEmail } = require('../services/emailService');
const { logAudit } = require('../services/auditService');
const router = express.Router();
const hashToken = (raw) => crypto.createHash('sha256').update(raw).digest('hex');

router.post('/register', async (req, res, next) => {
  try {
    const fullName = sanitizeText(req.body.fullName, 120);
    const universityEmail = sanitizeText(req.body.universityEmail, 255).toLowerCase();
    const password = req.body.password || '';
    const department = sanitizeText(req.body.department, 120) || 'General Studies';
    const university = sanitizeText(req.body.university, 150) || 'Northbridge University';
    if (!fullName || !universityEmail || !password) return res.status(400).json({ error: 'Full name, university email, and password are required.' });
    if (req.body.acceptedTerms === false) return res.status(400).json({ error: 'You must accept the Terms of Service and Privacy Policy.' });
    if (!isValidEmail(universityEmail)) return res.status(400).json({ error: 'Please enter a valid email address.' });
    const approvedDomains = await getSetting('approved_domains');
    const domain = universityEmail.split('@')[1] || '';
    if (!Array.isArray(approvedDomains) || !approvedDomains.map(d => d.toLowerCase()).includes(domain)) {
      return res.status(400).json({ error: 'Please use your verified university email', approvedDomains });
    }
    if (!isStrongPassword(password)) return res.status(400).json({ error: 'Password must be at least 8 characters and include both letters and digits.' });
    const existing = await db.query(`SELECT user_id FROM users WHERE LOWER(university_email) = $1`, [universityEmail]);
    if (existing.rows.length) return res.status(409).json({ error: 'An account with this email already exists', code: 'EMAIL_EXISTS' });

    const passwordHash = await bcrypt.hash(password, 12);
    const rawToken = crypto.randomBytes(32).toString('hex');
    const user = await db.withTransaction(async (client) => {
      const u = (await client.query(
        `INSERT INTO users (full_name, university_email, password_hash, department, university, role, is_verified, credit_balance)
         VALUES ($1,$2,$3,$4,$5,'student',FALSE,0) RETURNING user_id, full_name, university_email, department, university, is_verified`,
        [fullName, universityEmail, passwordHash, department, university]
      )).rows[0];
      await client.query(`INSERT INTO auth_tokens (user_id, token_hash, token_type, expires_at) VALUES ($1,$2,'email_verify',$3)`,
        [u.user_id, hashToken(rawToken), new Date(Date.now() + 86400000)]);
      await logAudit(client, { actorId: u.user_id, actorEmail: u.university_email, actorRole: 'student', action: 'USER_REGISTERED', targetType: 'user', targetId: u.user_id, ipAddress: req.ip });
      return u;
    });
    const verifyUrl = `${env.appUrl}/#verify-email?token=${rawToken}`;
    await sendEmail({ to: universityEmail, subject: 'Verify your SkillSwap university email', text: `Verify your account: ${verifyUrl}` });
    res.status(201).json({
      message: 'Account created! Please verify your university email.',
      user,
      ...(env.nodeEnv !== 'production' ? { devVerificationToken: rawToken, devVerificationUrl: verifyUrl } : {}),
    });
  } catch (err) { next(err); }
});

router.get('/verify-email/:token', async (req, res, next) => {
  try {
    const tokenHash = hashToken(req.params.token || '');
    const welcomeCredits = Number(await getSetting('welcome_credits')) || env.defaultWelcomeCredits;
    const user = await db.withTransaction(async (client) => {
      const tok = (await client.query(`SELECT token_id, user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = $1 AND token_type = 'email_verify' FOR UPDATE`, [tokenHash])).rows[0];
      if (!tok || tok.used_at || new Date(tok.expires_at) < new Date()) {
        const e = new Error('Verification link is invalid or expired.'); e.statusCode = 400; throw e;
      }
      await client.query(`UPDATE auth_tokens SET used_at = NOW() WHERE token_id = $1`, [tok.token_id]);
      await client.query(`UPDATE users SET is_verified = TRUE, updated_at = NOW() WHERE user_id = $1`, [tok.user_id]);
      await grantWelcomeBonus(client, tok.user_id, welcomeCredits);
      const u = (await client.query(`SELECT user_id, full_name, university_email, is_verified, credit_balance FROM users WHERE user_id = $1`, [tok.user_id])).rows[0];
      await logAudit(client, { actorId: u.user_id, actorEmail: u.university_email, actorRole: 'student', action: 'EMAIL_VERIFIED', targetType: 'user', targetId: u.user_id, metadata: { welcomeCredits }, ipAddress: req.ip });
      return u;
    });
    res.json({ message: `Email verified! ${welcomeCredits} welcome campus credits added.`, user });
  } catch (err) { next(err); }
});

router.post('/resend-verification', async (req, res, next) => {
  try {
    const email = sanitizeText(req.body.universityEmail, 255).toLowerCase();
    const u = (await db.query(`SELECT user_id, full_name, university_email, is_verified FROM users WHERE LOWER(university_email) = $1`, [email])).rows[0];
    let devToken;
    if (u && !u.is_verified) {
      devToken = crypto.randomBytes(32).toString('hex');
      await db.withTransaction(async (client) => {
        await client.query(`UPDATE auth_tokens SET used_at = NOW() WHERE user_id = $1 AND token_type = 'email_verify' AND used_at IS NULL`, [u.user_id]);
        await client.query(`INSERT INTO auth_tokens (user_id, token_hash, token_type, expires_at) VALUES ($1,$2,'email_verify',$3)`, [u.user_id, hashToken(devToken), new Date(Date.now() + 86400000)]);
      });
      await sendEmail({ to: u.university_email, subject: 'New SkillSwap verification link', text: `${env.appUrl}/#verify-email?token=${devToken}` });
    }
    res.json({ message: 'If an unverified account exists, a new verification link has been sent.', ...(env.nodeEnv !== 'production' && devToken ? { devVerificationToken: devToken } : {}) });
  } catch (err) { next(err); }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = sanitizeText(req.body.universityEmail, 255).toLowerCase();
    const password = req.body.password || '';
    if (!email || !password) return res.status(400).json({ error: 'University email and password are required.' });
    const user = (await db.query(`SELECT * FROM users WHERE LOWER(university_email) = $1`, [email])).rows[0];
    if (!user) return res.status(401).json({ error: 'Incorrect email or password' });
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      return res.status(423).json({ error: 'Account temporarily locked due to too many failed attempts. Please try again later.' });
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      const attempts = (user.failed_login_attempts || 0) + 1;
      const shouldLock = attempts >= env.loginMaxAttempts;
      await db.query(`UPDATE users SET failed_login_attempts = $1, locked_until = $2, updated_at = NOW() WHERE user_id = $3`,
        [shouldLock ? 0 : attempts, shouldLock ? new Date(Date.now() + env.loginLockoutMinutes * 60000) : null, user.user_id]);
      await logAudit(db, { actorId: user.user_id, actorEmail: user.university_email, actorRole: user.role, action: shouldLock ? 'LOGIN_LOCKED' : 'LOGIN_FAILED', targetType: 'user', targetId: user.user_id, ipAddress: req.ip });
      if (shouldLock) return res.status(423).json({ error: `Account temporarily locked for ${env.loginLockoutMinutes} minutes.` });
      return res.status(401).json({ error: 'Incorrect email or password' });
    }
    if (!user.is_verified) return res.status(403).json({ error: 'Please verify your university email', code: 'EMAIL_UNVERIFIED' });
    if (user.account_status === 'suspended') return res.status(403).json({ error: 'Your account has been suspended.', code: 'ACCOUNT_SUSPENDED' });
    await db.query(`UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_active_at = NOW(), updated_at = NOW() WHERE user_id = $1`, [user.user_id]);
    await logAudit(db, { actorId: user.user_id, actorEmail: user.university_email, actorRole: user.role, action: 'LOGIN_SUCCESS', targetType: 'user', targetId: user.user_id, ipAddress: req.ip });
    const token = signToken(user);
    setAuthCookie(res, token);
    res.json({
      message: 'Logged in successfully', token,
      user: { userId: user.user_id, fullName: user.full_name, universityEmail: user.university_email, department: user.department, university: user.university, role: user.role, isVerified: user.is_verified, creditBalance: user.credit_balance, completedExchanges: user.completed_exchanges, memberSince: user.member_since },
    });
  } catch (err) { next(err); }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await db.query(`UPDATE users SET token_version = token_version + 1, updated_at = NOW() WHERE user_id = $1`, [req.user.user_id]);
    await logAudit(db, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: req.user.role, action: 'LOGOUT', targetType: 'user', targetId: req.user.user_id, ipAddress: req.ip });
    clearAuthCookie(res);
    res.json({ message: 'Logged out successfully' });
  } catch (err) { next(err); }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const email = sanitizeText(req.body.universityEmail, 255).toLowerCase();
    const u = (await db.query(`SELECT user_id, full_name, university_email FROM users WHERE LOWER(university_email) = $1`, [email])).rows[0];
    let devResetToken;
    if (u) {
      devResetToken = crypto.randomBytes(32).toString('hex');
      await db.withTransaction(async (client) => {
        await client.query(`UPDATE auth_tokens SET used_at = NOW() WHERE user_id = $1 AND token_type = 'password_reset' AND used_at IS NULL`, [u.user_id]);
        await client.query(`INSERT INTO auth_tokens (user_id, token_hash, token_type, expires_at) VALUES ($1,$2,'password_reset',$3)`, [u.user_id, hashToken(devResetToken), new Date(Date.now() + 3600000)]);
      });
      await sendEmail({ to: u.university_email, subject: 'Reset your SkillSwap password', text: `${env.appUrl}/#reset-password?token=${devResetToken}` });
    }
    res.json({ message: 'If an account exists for that email, a password reset link has been sent.', ...(env.nodeEnv !== 'production' && devResetToken ? { devResetToken } : {}) });
  } catch (err) { next(err); }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !isStrongPassword(newPassword)) return res.status(400).json({ error: 'Valid token and strong password (8+ chars, letters & digits) required.' });
    const hash = await bcrypt.hash(newPassword, 12);
    await db.withTransaction(async (client) => {
      const tok = (await client.query(`SELECT token_id, user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = $1 AND token_type = 'password_reset' FOR UPDATE`, [hashToken(token)])).rows[0];
      if (!tok || tok.used_at || new Date(tok.expires_at) < new Date()) { const e = new Error('Reset link invalid or expired.'); e.statusCode = 400; throw e; }
      await client.query(`UPDATE auth_tokens SET used_at = NOW() WHERE token_id = $1`, [tok.token_id]);
      await client.query(`UPDATE users SET password_hash = $1, token_version = token_version + 1, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE user_id = $2`, [hash, tok.user_id]);
    });
    res.json({ message: 'Password updated successfully.' });
  } catch (err) { next(err); }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const unread = (await db.query(`SELECT COUNT(*)::INTEGER AS c FROM notifications WHERE user_id = $1 AND is_read = FALSE`, [req.user.user_id])).rows[0].c;
    const pendingIn = (await db.query(`SELECT COUNT(*)::INTEGER AS c FROM exchange_requests WHERE owner_id = $1 AND status = 'pending'`, [req.user.user_id])).rows[0].c;
    res.json({
      user: { userId: req.user.user_id, fullName: req.user.full_name, universityEmail: req.user.university_email, department: req.user.department, university: req.user.university, role: req.user.role, isVerified: req.user.is_verified, creditBalance: req.user.credit_balance, completedExchanges: req.user.completed_exchanges, memberSince: req.user.member_since, notifyEmail: req.user.notify_email, notifyInApp: req.user.notify_in_app, showDepartment: req.user.show_department },
      unreadNotifications: unread, pendingIncomingRequests: pendingIn,
    });
  } catch (err) { next(err); }
});
module.exports = router;
