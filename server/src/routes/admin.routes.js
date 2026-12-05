const express = require('express');
const db = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { sanitizeText, isValidUuid } = require('../middleware/validate');
const { releaseCredits, refundCredits, adminAdjustCredits, awardActivityCredits, reconcileLedger } = require('../services/creditService');
const { uploadListingPhoto } = require('../middleware/upload');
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
    if (['Bonus', 'Hold', 'Release', 'Refund', 'Adjustment', 'Earned'].includes(type)) { params.push(type); where.push(`ct.type = $${params.length}`); }
    if (q) { params.push(`%${q}%`); where.push(`(u.full_name ILIKE $${params.length} OR u.university_email ILIKE $${params.length} OR er.transaction_code ILIKE $${params.length} OR ct.description ILIKE $${params.length})`); }
    const [rows, health] = await Promise.all([
      db.query(`SELECT ct.*, u.full_name, u.university_email, er.transaction_code, asub.submission_code FROM credit_transactions ct JOIN users u ON u.user_id=ct.user_id LEFT JOIN exchange_requests er ON er.request_id=ct.request_id LEFT JOIN activity_submissions asub ON asub.submission_id=ct.earn_submission_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ct.created_at DESC LIMIT 200`, params),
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

// ==================== ADMIN EARN CREDITS MANAGEMENT ====================
function parseActivityPayload(body) {
  const title = sanitizeText(body.title || '', 160);
  const category = sanitizeText(body.category || '', 80);
  const description = sanitizeText(body.description || '', 3000);
  const instructions = sanitizeText(body.instructions || '', 4000);
  const creditReward = parseInt(body.creditReward ?? body.credit_reward, 10);
  const participationType = (body.participationType ?? body.participation_type ?? 'one_time').toLowerCase();
  const rawMax = body.maxCompletions ?? body.max_completions;
  const maxCompletions = participationType === 'one_time' ? 1 : (rawMax === '' || rawMax === null || rawMax === undefined ? null : parseInt(rawMax, 10));
  const rawPeriodCount = body.periodLimitCount ?? body.period_limit_count;
  const periodLimitCount = participationType === 'one_time' || rawPeriodCount === '' || rawPeriodCount === null || rawPeriodCount === undefined ? null : parseInt(rawPeriodCount, 10);
  const rawPeriodUnit = body.periodLimitUnit ?? body.period_limit_unit;
  const periodLimitUnit = participationType === 'one_time' || !periodLimitCount || !rawPeriodUnit ? null : String(rawPeriodUnit).toLowerCase();
  const cooldownHours = participationType === 'one_time' ? 0 : Math.max(0, parseInt(body.cooldownHours ?? body.cooldown_hours ?? 0, 10) || 0);
  const evidenceRequired = body.evidenceRequired !== undefined ? (body.evidenceRequired === true || body.evidenceRequired === 'true') : (body.evidence_required !== undefined ? (body.evidence_required === true || body.evidence_required === 'true') : true);
  const evidenceInstructions = sanitizeText(body.evidenceInstructions ?? body.evidence_instructions ?? 'Provide a brief summary and upload supporting proof.', 1000);
  const startsAt = body.startsAt || body.starts_at || null;
  let deadlineAt = body.deadlineAt || body.deadline_at || null;
  if (deadlineAt && /^\d{4}-\d{2}-\d{2}$/.test(String(deadlineAt))) {
    deadlineAt = `${deadlineAt}T23:59:59.999Z`;
  }
  const status = (body.status || 'published').toLowerCase();

  if (title.length < 3 || !category || description.length < 10) {
    const e = new Error('Title (min 3 chars), category, and description (min 10 chars) are required.'); e.statusCode = 400; throw e;
  }
  if (!Number.isInteger(creditReward) || creditReward <= 0 || creditReward > 5000) {
    const e = new Error('Credit reward must be an integer between 1 and 5000.'); e.statusCode = 400; throw e;
  }
  if (!['one_time', 'repeatable'].includes(participationType)) {
    const e = new Error('Invalid participation type.'); e.statusCode = 400; throw e;
  }
  if (maxCompletions !== null && (!Number.isInteger(maxCompletions) || maxCompletions <= 0)) {
    const e = new Error('Max completions must be a positive integer.'); e.statusCode = 400; throw e;
  }
  if ((periodLimitCount && !['day', 'week', 'month'].includes(periodLimitUnit)) || (!periodLimitCount && periodLimitUnit)) {
    const e = new Error('Period limit count and unit (day/week/month) must be set together.'); e.statusCode = 400; throw e;
  }
  if (periodLimitCount !== null && (!Number.isInteger(periodLimitCount) || periodLimitCount <= 0)) {
    const e = new Error('Period limit count must be a positive integer.'); e.statusCode = 400; throw e;
  }
  if (!['draft', 'published', 'inactive', 'archived'].includes(status)) {
    const e = new Error('Invalid activity status.'); e.statusCode = 400; throw e;
  }
  if (startsAt && deadlineAt && new Date(deadlineAt) < new Date(startsAt)) {
    const e = new Error('Deadline must be after start date.'); e.statusCode = 400; throw e;
  }
  return {
    title, category, description, instructions, creditReward, participationType,
    maxCompletions, periodLimitCount, periodLimitUnit, cooldownHours,
    evidenceRequired, evidenceInstructions, startsAt: startsAt || null, deadlineAt: deadlineAt || null, status,
  };
}

router.get('/earn/activities', async (req, res, next) => {
  try {
    const status = (req.query.status || 'all').toLowerCase();
    const where = [], params = [];
    if (['draft', 'published', 'inactive', 'archived'].includes(status)) {
      params.push(status); where.push(`ea.status = $${params.length}`);
    }
    const rows = await db.query(
      `SELECT ea.*,
              COUNT(asub.submission_id) FILTER (WHERE asub.status = 'pending_review')::INTEGER AS pending_count,
              COUNT(asub.submission_id) FILTER (WHERE asub.status IN ('approved','completed'))::INTEGER AS approved_count,
              COALESCE(SUM(asub.credits_awarded) FILTER (WHERE asub.status IN ('approved','completed')), 0)::INTEGER AS total_credits_awarded
       FROM earn_activities ea
       LEFT JOIN activity_submissions asub ON asub.activity_id = ea.activity_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       GROUP BY ea.activity_id
       ORDER BY ea.created_at DESC`,
      params
    );
    res.json({ activities: rows.rows });
  } catch (err) { next(err); }
});

router.post('/earn/activities', uploadListingPhoto.single('image'), async (req, res, next) => {
  try {
    const p = parseActivityPayload(req.body);
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const activity = await db.withTransaction(async (client) => {
      const created = (await client.query(
        `INSERT INTO earn_activities (
           title, category, description, instructions, credit_reward, participation_type,
           max_completions, period_limit_count, period_limit_unit, cooldown_hours,
           evidence_required, evidence_instructions, image_url, starts_at, deadline_at, status, created_by
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
        [
          p.title, p.category, p.description, p.instructions, p.creditReward, p.participationType,
          p.maxCompletions, p.periodLimitCount, p.periodLimitUnit, p.cooldownHours,
          p.evidenceRequired, p.evidenceInstructions, imageUrl, p.startsAt, p.deadlineAt, p.status, req.user.user_id,
        ]
      )).rows[0];
      await logAudit(client, {
        actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin',
        action: 'ADMIN_EARN_ACTIVITY_CREATED', targetType: 'earn_activity', targetId: created.activity_id,
        reason: `Created activity: ${created.title}`, metadata: { creditReward: p.creditReward, participationType: p.participationType }, ipAddress: req.ip,
      });
      return created;
    });
    res.status(201).json({ message: 'Activity created.', activity });
  } catch (err) { next(err); }
});

router.patch('/earn/activities/:id', uploadListingPhoto.single('image'), async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid activity ID' });
    const p = parseActivityPayload(req.body);
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const activity = await db.withTransaction(async (client) => {
      const upd = (await client.query(
        `UPDATE earn_activities
         SET title=$1, category=$2, description=$3, instructions=$4, credit_reward=$5, participation_type=$6,
             max_completions=$7, period_limit_count=$8, period_limit_unit=$9, cooldown_hours=$10,
             evidence_required=$11, evidence_instructions=$12, image_url=COALESCE($13, image_url),
             starts_at=$14, deadline_at=$15, status=$16, updated_at=NOW()
         WHERE activity_id=$17 RETURNING *`,
        [
          p.title, p.category, p.description, p.instructions, p.creditReward, p.participationType,
          p.maxCompletions, p.periodLimitCount, p.periodLimitUnit, p.cooldownHours,
          p.evidenceRequired, p.evidenceInstructions, imageUrl, p.startsAt, p.deadlineAt, p.status, req.params.id,
        ]
      )).rows[0];
      if (!upd) { const e = new Error('Activity not found'); e.statusCode = 404; throw e; }
      await logAudit(client, {
        actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin',
        action: 'ADMIN_EARN_ACTIVITY_UPDATED', targetType: 'earn_activity', targetId: upd.activity_id,
        reason: `Updated activity: ${upd.title}`, ipAddress: req.ip,
      });
      return upd;
    });
    res.json({ message: 'Activity updated.', activity });
  } catch (err) { next(err); }
});

router.patch('/earn/activities/:id/status', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid activity ID' });
    const status = (req.body.status || '').toLowerCase();
    if (!['draft', 'published', 'inactive', 'archived'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status.' });
    }
    const activity = await db.withTransaction(async (client) => {
      const upd = (await client.query(
        `UPDATE earn_activities SET status=$1, updated_at=NOW() WHERE activity_id=$2 RETURNING *`,
        [status, req.params.id]
      )).rows[0];
      if (!upd) { const e = new Error('Activity not found'); e.statusCode = 404; throw e; }
      await logAudit(client, {
        actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin',
        action: `ADMIN_EARN_ACTIVITY_${status.toUpperCase()}`, targetType: 'earn_activity', targetId: upd.activity_id,
        reason: `Changed status to ${status}`, ipAddress: req.ip,
      });
      return upd;
    });
    res.json({ message: `Activity marked as ${status}.`, activity });
  } catch (err) { next(err); }
});

router.get('/earn/submissions', async (req, res, next) => {
  try {
    const status = (req.query.status || 'all').toLowerCase();
    const activityId = req.query.activityId || '';
    const q = sanitizeText(req.query.q || '', 120);
    const where = [], params = [];
    if (['in_progress', 'pending_review', 'approved', 'rejected', 'completed'].includes(status)) {
      params.push(status); where.push(`asub.status = $${params.length}`);
    }
    if (activityId && isValidUuid(activityId)) {
      params.push(activityId); where.push(`asub.activity_id = $${params.length}`);
    }
    if (q) {
      params.push(`%${q}%`);
      where.push(`(asub.submission_code ILIKE $${params.length} OR ea.title ILIKE $${params.length} OR u.full_name ILIKE $${params.length} OR u.university_email ILIKE $${params.length})`);
    }
    const rows = await db.query(
      `SELECT asub.*, ea.title AS activity_title, ea.category, ea.credit_reward, ea.participation_type,
              u.full_name AS student_name, u.university_email AS student_email, u.department AS student_department,
              rev.full_name AS reviewer_name
       FROM activity_submissions asub
       JOIN earn_activities ea ON ea.activity_id = asub.activity_id
       JOIN users u ON u.user_id = asub.student_id
       LEFT JOIN users rev ON rev.user_id = asub.reviewed_by
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY CASE WHEN asub.status = 'pending_review' THEN 0 ELSE 1 END, asub.submitted_at DESC NULLS LAST, asub.created_at DESC
       LIMIT 200`,
      params
    );
    res.json({ submissions: rows.rows });
  } catch (err) { next(err); }
});

router.post('/earn/submissions/:id/approve', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid submission ID' });
    const result = await db.withTransaction(async (client) => {
      const sub = (await client.query(`SELECT * FROM activity_submissions WHERE submission_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!sub) { const e = new Error('Submission not found'); e.statusCode = 404; throw e; }
      if (sub.student_id === req.user.user_id) {
        const e = new Error('Administrators cannot approve their own submissions.'); e.statusCode = 403; throw e;
      }
      if (sub.status !== 'pending_review') {
        const e = new Error(`Submission cannot be approved from status "${sub.status}".`); e.statusCode = 409; throw e;
      }

      const act = (await client.query(`SELECT * FROM earn_activities WHERE activity_id = $1 FOR UPDATE`, [sub.activity_id])).rows[0];
      if (!act) { const e = new Error('Activity not found'); e.statusCode = 404; throw e; }

      const approvedCountRes = await client.query(
        `SELECT COUNT(*)::INTEGER AS c FROM activity_submissions
         WHERE activity_id = $1 AND student_id = $2 AND status IN ('approved', 'completed') AND submission_id <> $3`,
        [act.activity_id, sub.student_id, sub.submission_id]
      );
      const priorApproved = approvedCountRes.rows[0].c;
      if (act.participation_type === 'one_time' && priorApproved >= 1) {
        const e = new Error('Student has already been rewarded for this one-time activity.'); e.statusCode = 409; throw e;
      }
      if (act.max_completions !== null && priorApproved >= act.max_completions) {
        const e = new Error(`Student has already reached max completions (${act.max_completions}).`); e.statusCode = 409; throw e;
      }

      const txn = await awardActivityCredits(client, {
        studentId: sub.student_id,
        submissionId: sub.submission_id,
        activityTitle: act.title,
        amount: act.credit_reward,
        adminId: req.user.user_id,
      });

      const updatedSub = (await client.query(
        `UPDATE activity_submissions
         SET status = 'approved', credits_awarded = $1, reviewed_by = $2, reviewed_at = NOW(), updated_at = NOW()
         WHERE submission_id = $3 RETURNING *`,
        [act.credit_reward, req.user.user_id, sub.submission_id]
      )).rows[0];

      await createNotification(client, {
        userId: sub.student_id,
        title: `Credits Earned: +${act.credit_reward} cr`,
        body: `Your submission (${sub.submission_code}) for "${act.title}" was approved! ${act.credit_reward} credits have been added to your balance.`,
        link: '#profile/credits',
        sendMail: true,
      });

      await logAudit(client, {
        actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin',
        action: 'ADMIN_EARN_SUBMISSION_APPROVED', targetType: 'earn_submission', targetId: sub.submission_id,
        reason: `Approved ${sub.submission_code} (+${act.credit_reward} cr)`,
        metadata: { studentId: sub.student_id, activityId: act.activity_id, creditsAwarded: act.credit_reward, txnId: txn.txn_id },
        ipAddress: req.ip,
      });

      return { submission: updatedSub, transaction: txn };
    });
    res.json({ message: 'Submission approved and credits awarded.', ...result });
  } catch (err) { next(err); }
});

router.post('/earn/submissions/:id/reject', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid submission ID' });
    const rejectionReason = sanitizeText(req.body.rejectionReason || req.body.reason || '', 1000);
    if (rejectionReason.length < 5) return res.status(400).json({ error: 'Rejection reason (min 5 chars) is required.' });

    const updatedSub = await db.withTransaction(async (client) => {
      const sub = (await client.query(`SELECT * FROM activity_submissions WHERE submission_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!sub) { const e = new Error('Submission not found'); e.statusCode = 404; throw e; }
      if (sub.status !== 'pending_review') {
        const e = new Error(`Submission cannot be rejected from status "${sub.status}".`); e.statusCode = 409; throw e;
      }
      const act = (await client.query(`SELECT title FROM earn_activities WHERE activity_id = $1`, [sub.activity_id])).rows[0];

      const upd = (await client.query(
        `UPDATE activity_submissions
         SET status = 'rejected', rejection_reason = $1, reviewed_by = $2, reviewed_at = NOW(), updated_at = NOW()
         WHERE submission_id = $3 RETURNING *`,
        [rejectionReason, req.user.user_id, sub.submission_id]
      )).rows[0];

      await createNotification(client, {
        userId: sub.student_id,
        title: `Submission Needs Attention: ${act ? act.title : sub.submission_code}`,
        body: `Your submission (${sub.submission_code}) was rejected. Reason: ${rejectionReason}`,
        link: '#earn',
        sendMail: true,
      });

      await logAudit(client, {
        actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: 'admin',
        action: 'ADMIN_EARN_SUBMISSION_REJECTED', targetType: 'earn_submission', targetId: sub.submission_id,
        reason: rejectionReason, ipAddress: req.ip,
      });
      return upd;
    });

    res.json({ message: 'Submission rejected.', submission: updatedSub });
  } catch (err) { next(err); }
});

module.exports = router;
