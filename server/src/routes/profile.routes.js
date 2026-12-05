const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { sanitizeText, isStrongPassword, isValidUuid } = require('../middleware/validate');
const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const activeListings = (await db.query(`SELECT COUNT(*)::INTEGER AS c FROM listings WHERE owner_id = $1 AND status = 'active'`, [req.user.user_id])).rows[0].c;
    res.json({ profile: { userId: req.user.user_id, fullName: req.user.full_name, universityEmail: req.user.university_email, department: req.user.department, university: req.user.university, role: req.user.role, isVerified: req.user.is_verified, creditBalance: req.user.credit_balance, activeListings, completedExchanges: req.user.completed_exchanges, memberSince: req.user.member_since, notifyEmail: req.user.notify_email, notifyInApp: req.user.notify_in_app, showDepartment: req.user.show_department } });
  } catch (err) { next(err); }
});

router.patch('/', requireAuth, async (req, res, next) => {
  try {
    const fullName = sanitizeText(req.body.fullName, 120), department = sanitizeText(req.body.department, 120), university = sanitizeText(req.body.university, 150);
    if (fullName.length < 2 || !department) return res.status(400).json({ error: 'Valid name and department are required.' });
    const upd = (await db.query(`UPDATE users SET full_name=$1, department=$2, university=COALESCE(NULLIF($3,''),university), updated_at=NOW() WHERE user_id=$4 RETURNING user_id, full_name, university_email, department, university`, [fullName, department, university, req.user.user_id])).rows[0];
    res.json({ message: 'Profile updated.', profile: upd });
  } catch (err) { next(err); }
});

router.get('/credits', requireAuth, async (req, res, next) => {
  try {
    const [txns, held] = await Promise.all([
      db.query(`SELECT ct.*, er.transaction_code, l.title AS listing_title, asub.submission_code, ea.title AS activity_title
                FROM credit_transactions ct
                LEFT JOIN exchange_requests er ON er.request_id = ct.request_id
                LEFT JOIN listings l ON l.listing_id = er.listing_id
                LEFT JOIN activity_submissions asub ON asub.submission_id = ct.earn_submission_id
                LEFT JOIN earn_activities ea ON ea.activity_id = asub.activity_id
                WHERE ct.user_id = $1 ORDER BY ct.created_at DESC`, [req.user.user_id]),
      db.query(`SELECT COALESCE(SUM(credit_value),0)::INTEGER AS held FROM exchange_requests WHERE borrower_id = $1 AND status IN ('accepted','borrowed','returned')`, [req.user.user_id]),
    ]);
    res.json({ availableBalance: req.user.credit_balance, heldCredits: held.rows[0].held, transactions: txns.rows });
  } catch (err) { next(err); }
});

router.patch('/settings', requireAuth, async (req, res, next) => {
  try {
    const notifyEmail = typeof req.body.notifyEmail === 'boolean' ? req.body.notifyEmail : req.user.notify_email;
    const notifyInApp = typeof req.body.notifyInApp === 'boolean' ? req.body.notifyInApp : req.user.notify_in_app;
    const showDepartment = typeof req.body.showDepartment === 'boolean' ? req.body.showDepartment : req.user.show_department;
    await db.query(`UPDATE users SET notify_email=$1, notify_in_app=$2, show_department=$3, updated_at=NOW() WHERE user_id=$4`, [notifyEmail, notifyInApp, showDepartment, req.user.user_id]);
    if (req.body.currentPassword && req.body.newPassword) {
      if (!isStrongPassword(req.body.newPassword)) return res.status(400).json({ error: 'New password must be 8+ chars with letters and digits.' });
      const pw = (await db.query(`SELECT password_hash FROM users WHERE user_id = $1`, [req.user.user_id])).rows[0].password_hash;
      if (!(await bcrypt.compare(req.body.currentPassword, pw))) return res.status(400).json({ error: 'Current password is incorrect.' });
      await db.query(`UPDATE users SET password_hash=$1, updated_at=NOW() WHERE user_id=$2`, [await bcrypt.hash(req.body.newPassword, 12), req.user.user_id]);
    }
    res.json({ message: 'Settings saved.', settings: { notifyEmail, notifyInApp, showDepartment } });
  } catch (err) { next(err); }
});

router.get('/notifications', requireAuth, async (req, res, next) => {
  try {
    const rows = await db.query(`SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40`, [req.user.user_id]);
    res.json({ notifications: rows.rows });
  } catch (err) { next(err); }
});

router.patch('/notifications/read-all', requireAuth, async (req, res, next) => {
  try { await db.query(`UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE`, [req.user.user_id]); res.json({ message: 'All marked read.' }); } catch (err) { next(err); }
});

router.patch('/notifications/:id/read', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    await db.query(`UPDATE notifications SET is_read = TRUE WHERE notification_id = $1 AND user_id = $2`, [req.params.id, req.user.user_id]);
    res.json({ message: 'Marked read.' });
  } catch (err) { next(err); }
});
module.exports = router;
