const express = require('express');
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { sanitizeText, isValidUuid } = require('../middleware/validate');
const { releaseCredits, refundCredits, adminAdjustCredits, reconcileLedger } = require('../services/creditService');
const { getAllSettings, setSetting } = require('../services/settingsService');
const { createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');
const router = express.Router();
router.use(requireAuth, requireAdmin);

router.get('/overview', async (_req, res, next) => {
  try {
    const [u, l, e, i, ledger, logs] = await Promise.all([
      db.query(`SELECT COUNT(*)::INTEGER AS total, COUNT(*) FILTER (WHERE is_verified)::INTEGER AS verified, COUNT(*) FILTER (WHERE account_status='suspended')::INTEGER AS suspended, COUNT(*) FILTER (WHERE role='admin')::INTEGER AS admins FROM users`),
      db.query(`SELECT COUNT(*)::INTEGER AS total, COUNT(*) FILTER (WHERE status='active')::INTEGER AS active, COUNT(*) FILTER (WHERE status='hidden')::INTEGER AS hidden, COUNT(*) FILTER (WHERE status='removed')::INTEGER AS removed FROM listings`),
      db.query(`SELECT COUNT(*)::INTEGER AS total, COUNT(*) FILTER (WHERE status='pending')::INTEGER AS pending, COUNT(*) FILTER (WHERE status IN ('accepted','borrowed','returned'))::INTEGER AS active, COUNT(*) FILTER (WHERE status='complete')::INTEGER AS completed, COUNT(*) FILTER (WHERE is_flagged)::INTEGER AS flagged FROM exchange_requests`),
      db.query(`SELECT COUNT(*)::INTEGER AS total, COUNT(*) FILTER (WHERE status='open')::INTEGER AS open, COUNT(*) FILTER (WHERE status='in_review')::INTEGER AS in_review, COUNT(*) FILTER (WHERE status='resolved')::INTEGER AS resolved FROM issue_reports`),
      reconcileLedger(db),
      db.query(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 10`),
    ]);
    res.json({ users: u.rows[0], listings: l.rows[0], exchanges: e.rows[0], issues: i.rows[0], ledgerHealth: ledger, recentAuditLogs: logs.rows });
  } catch (err) { next(err); }
});

router.get('/users', async (req, res, next) => {
  try {
    const q = sanitizeText(req.query.q || '', 120), status = (req.query.status || 'all').toLowerCase(), role = (req.query.role || 'all').toLowerCase();
    const where = [], params = [];
    if (q) { params.push(`%${q}%`); where.push(`(full_name ILIKE $${params.length} OR university_email ILIKE $${params.length} OR department ILIKE $${params.length})`); }
    if (['active', 'suspended'].includes(status)) { params.push(status); where.push(`account_status = $${params.length}`); }
    if (['student', 'admin'].includes(role)) { params.push(role); where.push(`role = $${params.length}`); }
    const rows = await db.query(`SELECT user_id, full_name, university_email, department, university, role, account_status, suspension_reason, is_verified, credit_balance, completed_exchanges, member_since, (SELECT COUNT(*)::INTEGER FROM listings l WHERE l.owner_id=users.user_id AND l.status<>'removed') AS listing_count FROM users ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC`, params);
    res.json({ users: rows.rows });
  } catch (err) { next(err); }
});

router.patch('/users/:id/status', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    const status = (req.body.status || '').toLowerCase(), reason = sanitizeText(req.body.reason || '', 500);
    if (!['active', 'suspended'].includes(status) || reason.length < 5) return res.status(400).json({ error: 'Valid status and reason (min 5 chars) required.' });
    if (req.params.id === req.user.user_id && status === 'suspended') return res.status(400).json({ error: 'Cannot suspend your own admin account.' });
    const user = await db.withTransaction(async (client) => {
      const u = (await client.query(`UPDATE users SET account_status=$1, suspension_reason=$2, token_version=CASE WHEN $1='suspended' THEN token_version+1 ELSE token_version END, updated_at=NOW() WHERE user_id=$3 RETURNING user_id, full_name, university_email, account_status, role`, [status, status === 'suspended' ? reason : null, req.params.id])).rows[0];
      if (!u) { const e = new Error('User not found'); e.statusCode = 404; throw e; }
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin', action: status === 'suspended' ? 'ADMIN_USER_SUSPENDED' : 'ADMIN_USER_REACTIVATED', targetType: 'user', targetId: u.user_id, reason, ipAddress: req.ip });
      return u;
    });
    res.json({ message: `User updated to ${status}.`, user });
  } catch (err) { next(err); }
});

router.patch('/users/:id/role', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    const role = (req.body.role || '').toLowerCase(), reason = sanitizeText(req.body.reason || '', 500);
    if (!['student', 'admin'].includes(role) || reason.length < 5) return res.status(400).json({ error: 'Valid role and reason (min 5 chars) required.' });
    if (req.params.id === req.user.user_id && role !== 'admin') return res.status(400).json({ error: 'Cannot demote your own admin account.' });
    const user = await db.withTransaction(async (client) => {
      const u = (await client.query(`UPDATE users SET role=$1, updated_at=NOW() WHERE user_id=$2 RETURNING user_id, full_name, university_email, role`, [role, req.params.id])).rows[0];
      if (!u) { const e = new Error('User not found'); e.statusCode = 404; throw e; }
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin', action: 'ADMIN_ROLE_CHANGED', targetType: 'user', targetId: u.user_id, reason, metadata: { newRole: role }, ipAddress: req.ip });
      return u;
    });
    res.json({ message: `Role updated to ${role}.`, user });
  } catch (err) { next(err); }
});

router.get('/listings', async (req, res, next) => {
  try {
    const status = (req.query.status || 'all').toLowerCase(), q = sanitizeText(req.query.q || '', 120);
    const where = [], params = [];
    if (['active', 'paused', 'hidden', 'removed'].includes(status)) { params.push(status); where.push(`l.status = $${params.length}`); }
    if (q) { params.push(`%${q}%`); where.push(`(l.title ILIKE $${params.length} OR l.category ILIKE $${params.length} OR u.full_name ILIKE $${params.length})`); }
    const rows = await db.query(`SELECT l.*, u.full_name AS owner_name, u.university_email AS owner_email FROM listings l JOIN users u ON u.user_id = l.owner_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.created_at DESC`, params);
    res.json({ listings: rows.rows });
  } catch (err) { next(err); }
});

router.patch('/listings/:id/status', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    const status = (req.body.status || '').toLowerCase(), reason = sanitizeText(req.body.reason || '', 500);
    if (!['active', 'hidden', 'removed'].includes(status) || reason.length < 5) return res.status(400).json({ error: 'Valid status and reason (min 5 chars) required.' });
    const listing = await db.withTransaction(async (client) => {
      const l = (await client.query(`UPDATE listings SET status=$1, moderation_reason=$2, updated_at=NOW() WHERE listing_id=$3 RETURNING *`, [status, status === 'active' ? null : reason, req.params.id])).rows[0];
      if (!l) { const e = new Error('Listing not found'); e.statusCode = 404; throw e; }
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin', action: `ADMIN_LISTING_${status.toUpperCase()}`, targetType: 'listing', targetId: l.listing_id, reason, ipAddress: req.ip });
      await createNotification(client, { userId: l.owner_id, title: `Listing ${status}: ${l.title}`, body: `Admin changed your listing status to ${status}. Reason: ${reason}`, link: '#profile/listings' });
      return l;
    });
    res.json({ message: `Listing updated to ${status}.`, listing });
  } catch (err) { next(err); }
});

router.get('/exchanges', async (req, res, next) => {
  try {
    const status = (req.query.status || 'all').toLowerCase(), flagged = req.query.flagged === 'true', q = sanitizeText(req.query.q || '', 120);
    const where = [], params = [];
    if (status !== 'all') { params.push(status); where.push(`er.status = $${params.length}`); }
    if (flagged) where.push(`er.is_flagged = TRUE`);
    if (q) { params.push(`%${q}%`); where.push(`(er.transaction_code ILIKE $${params.length} OR l.title ILIKE $${params.length} OR uo.full_name ILIKE $${params.length} OR ub.full_name ILIKE $${params.length})`); }
    const rows = await db.query(`SELECT er.*, l.title AS listing_title, uo.full_name AS owner_name, ub.full_name AS borrower_name, (SELECT COUNT(*)::INTEGER FROM issue_reports ir WHERE ir.request_id=er.request_id AND ir.status IN ('open','in_review')) AS open_issues FROM exchange_requests er JOIN listings l ON l.listing_id=er.listing_id JOIN users uo ON uo.user_id=er.owner_id JOIN users ub ON ub.user_id=er.borrower_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY er.created_at DESC`, params);
    res.json({ exchanges: rows.rows });
  } catch (err) { next(err); }
});

router.patch('/exchanges/:id/flag', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    const isFlagged = Boolean(req.body.isFlagged), reason = sanitizeText(req.body.reason || '', 500);
    if (reason.length < 5) return res.status(400).json({ error: 'Reason (min 5 chars) required.' });
    const ex = await db.withTransaction(async (client) => {
      const r = (await client.query(`UPDATE exchange_requests SET is_flagged=$1, flag_reason=$2, updated_at=NOW() WHERE request_id=$3 RETURNING *`, [isFlagged, isFlagged ? reason : null, req.params.id])).rows[0];
      if (!r) { const e = new Error('Exchange not found'); e.statusCode = 404; throw e; }
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin', action: isFlagged ? 'ADMIN_EXCHANGE_FLAGGED' : 'ADMIN_EXCHANGE_UNFLAGGED', targetType: 'exchange', targetId: r.request_id, reason, ipAddress: req.ip });
      return r;
    });
    res.json({ message: 'Exchange flag updated.', exchange: ex });
  } catch (err) { next(err); }
});

router.get('/issues', async (req, res, next) => {
  try {
    const status = (req.query.status || 'all').toLowerCase();
    const where = [], params = [];
    if (['open', 'in_review', 'resolved', 'rejected'].includes(status)) { params.push(status); where.push(`ir.status = $${params.length}`); }
    const rows = await db.query(`SELECT ir.*, er.transaction_code, er.status AS exchange_status, er.credit_value, l.title AS listing_title, ur.full_name AS reporter_name, uo.full_name AS owner_name, ub.full_name AS borrower_name FROM issue_reports ir JOIN exchange_requests er ON er.request_id=ir.request_id JOIN listings l ON l.listing_id=er.listing_id JOIN users ur ON ur.user_id=ir.reported_by JOIN users uo ON uo.user_id=er.owner_id JOIN users ub ON ub.user_id=er.borrower_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ir.created_at DESC`, params);
    res.json({ issues: rows.rows });
  } catch (err) { next(err); }
});

router.patch('/issues/:id', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    const status = (req.body.status || '').toLowerCase(), internalNotes = sanitizeText(req.body.internalNotes || '', 2000), resolutionSummary = sanitizeText(req.body.resolutionSummary || '', 2000), creditAction = (req.body.creditAction || 'none').toLowerCase();
    if (!['open', 'in_review', 'resolved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid status.' });
    if (['resolved', 'rejected'].includes(status) && resolutionSummary.length < 5) return res.status(400).json({ error: 'Resolution summary (min 5 chars) required.' });
    const issue = await db.withTransaction(async (client) => {
      const iss = (await client.query(`SELECT ir.*, er.borrower_id, er.owner_id, er.credit_value, er.transaction_code FROM issue_reports ir JOIN exchange_requests er ON er.request_id=ir.request_id WHERE ir.issue_id=$1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!iss) { const e = new Error('Issue not found'); e.statusCode = 404; throw e; }
      if (status === 'resolved' && creditAction === 'release_to_owner') {
        await releaseCredits(client, { ownerId: iss.owner_id, requestId: iss.request_id, amount: iss.credit_value, description: `Admin resolution (${iss.issue_code}): released to owner` });
        await client.query(`UPDATE exchange_requests SET status='complete', completed_at=NOW(), updated_at=NOW() WHERE request_id=$1`, [iss.request_id]);
      } else if (status === 'resolved' && creditAction === 'refund_to_borrower') {
        await refundCredits(client, { borrowerId: iss.borrower_id, requestId: iss.request_id, amount: iss.credit_value, description: `Admin resolution (${iss.issue_code}): refunded to borrower` });
        await client.query(`UPDATE exchange_requests SET status='cancelled', cancelled_at=NOW(), updated_at=NOW() WHERE request_id=$1`, [iss.request_id]);
      }
      const closing = ['resolved', 'rejected'].includes(status);
      const upd = (await client.query(`UPDATE issue_reports SET status=$1, internal_notes=$2, resolution_summary=$3, credit_action=$4, resolved_by=CASE WHEN $5 THEN $6::uuid ELSE resolved_by END, resolved_at=CASE WHEN $5 THEN NOW() ELSE resolved_at END, updated_at=NOW() WHERE issue_id=$7 RETURNING *`, [status, internalNotes, resolutionSummary, creditAction, closing, req.user.user_id, iss.issue_id])).rows[0];
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin', action: `ADMIN_ISSUE_${status.toUpperCase()}`, targetType: 'issue', targetId: iss.issue_id, reason: resolutionSummary || internalNotes, metadata: { creditAction }, ipAddress: req.ip });
      return upd;
    });
    res.json({ message: `Issue updated to ${status}.`, issue });
  } catch (err) { next(err); }
});

router.get('/credits/ledger', async (req, res, next) => {
  try {
    const type = req.query.type || 'all', q = sanitizeText(req.query.q || '', 120);
    const where = [], params = [];
    if (['Bonus', 'Hold', 'Release', 'Refund', 'Adjustment'].includes(type)) { params.push(type); where.push(`ct.type = $${params.length}`); }
    if (q) { params.push(`%${q}%`); where.push(`(u.full_name ILIKE $${params.length} OR u.university_email ILIKE $${params.length} OR er.transaction_code ILIKE $${params.length})`); }
    const [rows, health] = await Promise.all([
      db.query(`SELECT ct.*, u.full_name, u.university_email, er.transaction_code FROM credit_transactions ct JOIN users u ON u.user_id=ct.user_id LEFT JOIN exchange_requests er ON er.request_id=ct.request_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ct.created_at DESC LIMIT 200`, params),
      reconcileLedger(db),
    ]);
    res.json({ transactions: rows.rows, reconciliation: health });
  } catch (err) { next(err); }
});

router.post('/credits/adjust', async (req, res, next) => {
  try {
    const { userId, amount, reason } = req.body;
    if (!isValidUuid(userId)) return res.status(400).json({ error: 'Valid userId required.' });
    const txn = await db.withTransaction(async (client) => {
      const t = await adminAdjustCredits(client, { adminId: req.user.user_id, userId, amount: parseInt(amount, 10), reason });
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin', action: 'ADMIN_CREDIT_ADJUSTED', targetType: 'user', targetId: userId, reason, metadata: { amount: parseInt(amount, 10) }, ipAddress: req.ip });
      return t;
    });
    res.status(201).json({ message: 'Credit adjustment recorded.', transaction: txn });
  } catch (err) { next(err); }
});

router.get('/audit-logs', async (req, res, next) => {
  try {
    const q = sanitizeText(req.query.q || '', 120);
    const params = []; const where = [];
    if (q) { params.push(`%${q}%`); where.push(`(actor_email ILIKE $1 OR action ILIKE $1 OR reason ILIKE $1)`); }
    const rows = await db.query(`SELECT * FROM audit_logs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT 200`, params);
    res.json({ logs: rows.rows });
  } catch (err) { next(err); }
});

router.get('/settings', async (_req, res, next) => {
  try { res.json({ settings: await getAllSettings(db) }); } catch (err) { next(err); }
});

router.patch('/settings', async (req, res, next) => {
  try {
    const { approved_domains, welcome_credits, pending_expiry_hours, auto_complete_hours, max_listing_credits } = req.body;
    await db.withTransaction(async (client) => {
      if (Array.isArray(approved_domains)) {
        const cleaned = approved_domains.map(d => String(d).trim().toLowerCase().replace(/^@/, '')).filter(d => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d));
        if (!cleaned.length) { const e = new Error('At least one valid domain required.'); e.statusCode = 400; throw e; }
        await setSetting('approved_domains', cleaned, req.user.user_id, client);
      }
      if (welcome_credits !== undefined) await setSetting('welcome_credits', parseInt(welcome_credits, 10), req.user.user_id, client);
      if (pending_expiry_hours !== undefined) await setSetting('pending_expiry_hours', parseInt(pending_expiry_hours, 10), req.user.user_id, client);
      if (auto_complete_hours !== undefined) await setSetting('auto_complete_hours', parseInt(auto_complete_hours, 10), req.user.user_id, client);
      if (max_listing_credits !== undefined) await setSetting('max_listing_credits', parseInt(max_listing_credits, 10), req.user.user_id, client);
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin', action: 'ADMIN_SETTINGS_UPDATED', targetType: 'settings', reason: 'Updated platform configuration', metadata: req.body, ipAddress: req.ip });
    });
    res.json({ message: 'Platform settings saved.', settings: await getAllSettings(db) });
  } catch (err) { next(err); }
});
module.exports = router;
