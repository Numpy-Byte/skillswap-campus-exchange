const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { sanitizeText, isValidUuid } = require('../middleware/validate');
const { holdCredits, releaseCredits, refundCredits } = require('../services/creditService');
const { createNotification } = require('../services/notificationService');
const { logAudit } = require('../services/auditService');
const router = express.Router();

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { listingId, requestedDate, pickupTime, returnDate, message } = req.body;
    if (!isValidUuid(listingId) || !requestedDate || !pickupTime || !returnDate) return res.status(400).json({ error: 'Listing, dates, and pickup time are required.' });
    const today = new Date().toISOString().slice(0, 10);
    if (requestedDate < today) return res.status(400).json({ error: 'Requested date cannot be in the past.' });
    if (returnDate < requestedDate) return res.status(400).json({ error: 'Return date must be on or after requested date.' });
    const listing = (await db.query(`SELECT * FROM listings WHERE listing_id = $1`, [listingId])).rows[0];
    if (!listing || listing.status !== 'active') return res.status(404).json({ error: 'Listing is not available.' });
    if (listing.owner_id === req.user.user_id) return res.status(400).json({ error: 'You cannot request your own listing.' });
    const conflict = await db.query(`SELECT 1 FROM exchange_requests WHERE listing_id = $1 AND status IN ('accepted','borrowed')`, [listingId]);
    if (conflict.rows.length) return res.status(409).json({ error: 'Item is currently unavailable in another active exchange.' });
    if (req.user.credit_balance < listing.credit_value) return res.status(400).json({ error: `Not enough credits. You need ${listing.credit_value - req.user.credit_balance} more credit(s).`, code: 'INSUFFICIENT_CREDITS' });

    const ex = await db.withTransaction(async (client) => {
      const created = (await client.query(
        `INSERT INTO exchange_requests (listing_id, borrower_id, owner_id, credit_value, requested_date, pickup_time, return_date, message, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pending') RETURNING *`,
        [listing.listing_id, req.user.user_id, listing.owner_id, listing.credit_value, requestedDate, sanitizeText(pickupTime, 40), returnDate, sanitizeText(message || '', 1000)]
      )).rows[0];
      if (created.message) await client.query(`INSERT INTO messages (request_id, sender_id, body) VALUES ($1,$2,$3)`, [created.request_id, req.user.user_id, created.message]);
      await createNotification(client, { userId: listing.owner_id, title: `New request for ${listing.title}`, body: `${req.user.full_name} requested "${listing.title}" (${created.transaction_code}).`, link: `#exchange/${created.request_id}`, sendMail: true });
      return created;
    });
    res.status(201).json({ message: 'Request sent! Credits are held only once the owner accepts.', exchange: ex });
  } catch (err) { next(err); }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const status = (req.query.status || 'all').toLowerCase();
    const roleFilter = (req.query.role || 'all').toLowerCase();
    const sort = (req.query.sort || 'recent').toLowerCase();
    const baseWhere = roleFilter === 'borrower' ? ['er.borrower_id = $1'] : roleFilter === 'owner' ? ['er.owner_id = $1'] : ['(er.borrower_id = $1 OR er.owner_id = $1)'];
    const countsRes = await db.query(`SELECT er.status, COUNT(*)::INTEGER AS cnt FROM exchange_requests er WHERE ${baseWhere.join(' AND ')} GROUP BY er.status`, [req.user.user_id]);
    const counts = { all: 0, pending: 0, accepted: 0, borrowed: 0, returned: 0, complete: 0, declined: 0, cancelled: 0 };
    for (const r of countsRes.rows) { counts[r.status] = r.cnt; counts.all += r.cnt; }
    const params = [req.user.user_id]; const where = [...baseWhere];
    if (status !== 'all') { params.push(status); where.push(`er.status = $${params.length}`); }
    const orderBy = sort === 'oldest' ? 'er.created_at ASC' : sort === 'credits_desc' ? 'er.credit_value DESC, er.created_at DESC' : 'er.created_at DESC';
    const rows = await db.query(
      `SELECT er.*, l.title AS listing_title, l.type AS listing_type, l.pricing_unit, l.photo_url AS listing_photo, l.pickup_location,
              uo.full_name AS owner_name, uo.department AS owner_department, ub.full_name AS borrower_name, ub.department AS borrower_department,
              (SELECT COUNT(*)::INTEGER FROM issue_reports ir WHERE ir.request_id = er.request_id AND ir.status IN ('open','in_review')) AS open_issues
       FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id
       JOIN users uo ON uo.user_id = er.owner_id JOIN users ub ON ub.user_id = er.borrower_id
       WHERE ${where.join(' AND ')} ORDER BY ${orderBy}`, params);
    res.json({ counts, exchanges: rows.rows });
  } catch (err) { next(err); }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid exchange ID' });
    const ex = (await db.query(
      `SELECT er.*, l.title AS listing_title, l.type AS listing_type, l.pricing_unit, l.photo_url AS listing_photo, l.pickup_location, l.category AS listing_category,
              uo.full_name AS owner_name, uo.department AS owner_department, uo.is_verified AS owner_verified,
              ub.full_name AS borrower_name, ub.department AS borrower_department, ub.is_verified AS borrower_verified
       FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id
       JOIN users uo ON uo.user_id = er.owner_id JOIN users ub ON ub.user_id = er.borrower_id WHERE er.request_id = $1`, [req.params.id]
    )).rows[0];
    if (!ex) return res.status(404).json({ error: 'Exchange not found' });
    const isOwner = ex.owner_id === req.user.user_id, isBorrower = ex.borrower_id === req.user.user_id;
    if (!isOwner && !isBorrower && req.user.role !== 'admin') return res.status(403).json({ error: 'Access denied' });
    const [issues, credits] = await Promise.all([
      db.query(`SELECT issue_id, issue_code, category, description, status, resolution_summary, created_at FROM issue_reports WHERE request_id = $1 ORDER BY created_at DESC`, [ex.request_id]),
      db.query(`SELECT txn_id, type, amount, balance_after, description, created_at FROM credit_transactions WHERE request_id = $1 ORDER BY created_at ASC`, [ex.request_id]),
    ]);
    res.json({
      exchange: ex, viewerRole: isOwner ? 'owner' : isBorrower ? 'borrower' : 'admin',
      hasOpenIssue: issues.rows.some(i => i.status === 'open' || i.status === 'in_review'),
      isOverdue: ['accepted', 'borrowed'].includes(ex.status) && new Date(ex.return_date) < new Date(new Date().toISOString().slice(0, 10)),
      issues: issues.rows, creditHistory: credits.rows,
    });
  } catch (err) { next(err); }
});

router.post('/:id/accept', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid exchange ID' });
    const updated = await db.withTransaction(async (client) => {
      const ex = (await client.query(`SELECT er.*, l.title AS listing_title FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id WHERE er.request_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!ex) { const e = new Error('Exchange not found'); e.statusCode = 404; throw e; }
      if (ex.owner_id !== req.user.user_id) { const e = new Error('Only the listing owner can accept.'); e.statusCode = 403; throw e; }
      if (ex.status !== 'pending') { const e = new Error(`Cannot accept in "${ex.status}" status.`); e.statusCode = 409; throw e; }
      const conflict = await client.query(`SELECT 1 FROM exchange_requests WHERE listing_id = $1 AND status IN ('accepted','borrowed') AND request_id <> $2`, [ex.listing_id, ex.request_id]);
      if (conflict.rows.length) { const e = new Error('Another active exchange exists for this listing.'); e.statusCode = 409; throw e; }
      await holdCredits(client, { borrowerId: ex.borrower_id, requestId: ex.request_id, amount: ex.credit_value, description: `Credits held for ${ex.listing_title} (${ex.transaction_code})` });
      const upd = (await client.query(`UPDATE exchange_requests SET status = 'accepted', accepted_at = NOW(), updated_at = NOW() WHERE request_id = $1 RETURNING *`, [ex.request_id])).rows[0];
      await createNotification(client, { userId: ex.borrower_id, title: `Request accepted: ${ex.listing_title}`, body: `${ex.credit_value} campus credits are now held for ${ex.transaction_code}.`, link: `#exchange/${ex.request_id}`, sendMail: true });
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: req.user.role, action: 'EXCHANGE_ACCEPTED', targetType: 'exchange', targetId: ex.request_id, ipAddress: req.ip });
      return upd;
    });
    res.json({ message: 'Request accepted and credits held.', exchange: updated });
  } catch (err) { next(err); }
});

router.post('/:id/decline', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid exchange ID' });
    const reason = sanitizeText(req.body.reason || '', 500);
    const updated = await db.withTransaction(async (client) => {
      const ex = (await client.query(`SELECT er.*, l.title AS listing_title FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id WHERE er.request_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!ex) { const e = new Error('Exchange not found'); e.statusCode = 404; throw e; }
      if (ex.owner_id !== req.user.user_id) { const e = new Error('Only the owner can decline.'); e.statusCode = 403; throw e; }
      if (ex.status !== 'pending') { const e = new Error('Only pending requests can be declined.'); e.statusCode = 409; throw e; }
      const upd = (await client.query(`UPDATE exchange_requests SET status = 'declined', decline_reason = $2, declined_at = NOW(), updated_at = NOW() WHERE request_id = $1 RETURNING *`, [ex.request_id, reason])).rows[0];
      await createNotification(client, { userId: ex.borrower_id, title: `Request declined: ${ex.listing_title}`, body: `Request ${ex.transaction_code} was declined. No credits charged.`, link: `#exchange/${ex.request_id}` });
      return upd;
    });
    res.json({ message: 'Request declined.', exchange: updated });
  } catch (err) { next(err); }
});

router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid exchange ID' });
    const updated = await db.withTransaction(async (client) => {
      const ex = (await client.query(`SELECT er.*, l.title AS listing_title FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id WHERE er.request_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!ex) { const e = new Error('Exchange not found'); e.statusCode = 404; throw e; }
      if (ex.borrower_id !== req.user.user_id && ex.owner_id !== req.user.user_id) { const e = new Error('Forbidden'); e.statusCode = 403; throw e; }
      if (!['pending', 'accepted'].includes(ex.status)) { const e = new Error('Only pending or accepted exchanges can be cancelled.'); e.statusCode = 409; throw e; }
      if (ex.status === 'accepted') await refundCredits(client, { borrowerId: ex.borrower_id, requestId: ex.request_id, amount: ex.credit_value, description: `Refund for cancelled ${ex.transaction_code}` });
      const upd = (await client.query(`UPDATE exchange_requests SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW() WHERE request_id = $1 RETURNING *`, [ex.request_id])).rows[0];
      await createNotification(client, { userId: req.user.user_id === ex.borrower_id ? ex.owner_id : ex.borrower_id, title: `Exchange cancelled: ${ex.listing_title}`, body: `Exchange ${ex.transaction_code} was cancelled.`, link: `#exchange/${ex.request_id}` });
      return upd;
    });
    res.json({ message: 'Exchange cancelled.', exchange: updated });
  } catch (err) { next(err); }
});

router.post('/:id/pickup', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid exchange ID' });
    const updated = await db.withTransaction(async (client) => {
      const ex = (await client.query(`SELECT * FROM exchange_requests WHERE request_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!ex) { const e = new Error('Exchange not found'); e.statusCode = 404; throw e; }
      if (ex.owner_id !== req.user.user_id && ex.borrower_id !== req.user.user_id) { const e = new Error('Forbidden'); e.statusCode = 403; throw e; }
      if (ex.status !== 'accepted') { const e = new Error('Exchange must be Accepted first.'); e.statusCode = 409; throw e; }
      return (await client.query(`UPDATE exchange_requests SET status = 'borrowed', borrowed_at = NOW(), updated_at = NOW() WHERE request_id = $1 RETURNING *`, [ex.request_id])).rows[0];
    });
    res.json({ message: 'Handover confirmed (Borrowed).', exchange: updated });
  } catch (err) { next(err); }
});

router.post('/:id/mark-returned', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid exchange ID' });
    const updated = await db.withTransaction(async (client) => {
      const ex = (await client.query(`SELECT er.*, l.title AS listing_title FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id WHERE er.request_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!ex) { const e = new Error('Exchange not found'); e.statusCode = 404; throw e; }
      if (ex.borrower_id !== req.user.user_id) { const e = new Error('Only the borrower can mark returned.'); e.statusCode = 403; throw e; }
      if (ex.status !== 'borrowed') { const e = new Error('Exchange must be Borrowed first.'); e.statusCode = 409; throw e; }
      const upd = (await client.query(`UPDATE exchange_requests SET status = 'returned', returned_at = NOW(), updated_at = NOW() WHERE request_id = $1 RETURNING *`, [ex.request_id])).rows[0];
      await createNotification(client, { userId: ex.owner_id, title: `Return marked: ${ex.listing_title}`, body: `Please confirm receipt for ${ex.transaction_code} to release credits.`, link: `#exchange/${ex.request_id}` });
      return upd;
    });
    res.json({ message: 'Marked returned. Awaiting owner confirmation.', exchange: updated });
  } catch (err) { next(err); }
});

router.post('/:id/confirm-return', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid exchange ID' });
    const updated = await db.withTransaction(async (client) => {
      const ex = (await client.query(`SELECT er.*, l.title AS listing_title FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id WHERE er.request_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!ex) { const e = new Error('Exchange not found'); e.statusCode = 404; throw e; }
      if (ex.owner_id !== req.user.user_id) { const e = new Error('Only the owner can confirm return.'); e.statusCode = 403; throw e; }
      if (ex.status !== 'returned') { const e = new Error('Exchange must be Returned first.'); e.statusCode = 409; throw e; }
      const openIssue = await client.query(`SELECT 1 FROM issue_reports WHERE request_id = $1 AND status IN ('open','in_review')`, [ex.request_id]);
      if (openIssue.rows.length) { const e = new Error('Credits cannot be released while an issue report is open.'); e.statusCode = 409; throw e; }
      await releaseCredits(client, { ownerId: ex.owner_id, requestId: ex.request_id, amount: ex.credit_value, description: `Credits earned for ${ex.listing_title} (${ex.transaction_code})` });
      const upd = (await client.query(`UPDATE exchange_requests SET status = 'complete', completed_at = NOW(), updated_at = NOW() WHERE request_id = $1 RETURNING *`, [ex.request_id])).rows[0];
      await client.query(`UPDATE users SET completed_exchanges = completed_exchanges + 1, updated_at = NOW() WHERE user_id IN ($1,$2)`, [ex.owner_id, ex.borrower_id]);
      await createNotification(client, { userId: ex.borrower_id, title: `Exchange complete: ${ex.listing_title}`, body: `Exchange ${ex.transaction_code} is complete!`, link: `#exchange/${ex.request_id}` });
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: req.user.role, action: 'EXCHANGE_COMPLETED', targetType: 'exchange', targetId: ex.request_id, ipAddress: req.ip });
      return upd;
    });
    res.json({ message: 'Exchange completed and credits released!', exchange: updated });
  } catch (err) { next(err); }
});

router.get('/:id/messages', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    const ex = (await db.query(`SELECT borrower_id, owner_id FROM exchange_requests WHERE request_id = $1`, [req.params.id])).rows[0];
    if (!ex) return res.status(404).json({ error: 'Exchange not found' });
    if (ex.borrower_id !== req.user.user_id && ex.owner_id !== req.user.user_id && req.user.role !== 'admin') return res.status(403).json({ error: 'Access denied' });
    if (req.user.role !== 'admin') await db.query(`UPDATE messages SET is_read = TRUE WHERE request_id = $1 AND sender_id <> $2 AND is_read = FALSE`, [req.params.id, req.user.user_id]);
    const msgs = await db.query(`SELECT m.*, u.full_name AS sender_name FROM messages m JOIN users u ON u.user_id = m.sender_id WHERE m.request_id = $1 ORDER BY m.sent_at ASC`, [req.params.id]);
    res.json({ messages: msgs.rows });
  } catch (err) { next(err); }
});

router.post('/:id/messages', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    const body = sanitizeText(req.body.body, 2000);
    if (!body) return res.status(400).json({ error: 'Message cannot be empty.' });
    const ex = (await db.query(`SELECT er.borrower_id, er.owner_id, l.title AS listing_title FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id WHERE er.request_id = $1`, [req.params.id])).rows[0];
    if (!ex) return res.status(404).json({ error: 'Exchange not found' });
    if (ex.borrower_id !== req.user.user_id && ex.owner_id !== req.user.user_id) return res.status(403).json({ error: 'Forbidden' });
    const msg = (await db.query(`INSERT INTO messages (request_id, sender_id, body) VALUES ($1,$2,$3) RETURNING *`, [req.params.id, req.user.user_id, body])).rows[0];
    await createNotification(db, { userId: req.user.user_id === ex.borrower_id ? ex.owner_id : ex.borrower_id, title: `New message on ${ex.listing_title}`, body: `${req.user.full_name}: ${body.slice(0, 120)}`, link: `#exchange/${req.params.id}` });
    res.status(201).json({ message: { ...msg, sender_name: req.user.full_name } });
  } catch (err) { next(err); }
});

router.post('/:id/issues', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid ID' });
    const category = sanitizeText(req.body.category, 80), description = sanitizeText(req.body.description, 2000);
    if (!category || description.length < 10) return res.status(400).json({ error: 'Category and description (min 10 chars) required.' });
    const ex = (await db.query(`SELECT er.*, l.title AS listing_title FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id WHERE er.request_id = $1`, [req.params.id])).rows[0];
    if (!ex) return res.status(404).json({ error: 'Exchange not found' });
    if (ex.borrower_id !== req.user.user_id && ex.owner_id !== req.user.user_id) return res.status(403).json({ error: 'Forbidden' });
    const issue = await db.withTransaction(async (client) => {
      const iss = (await client.query(`INSERT INTO issue_reports (request_id, reported_by, category, description, status) VALUES ($1,$2,$3,$4,'open') RETURNING *`, [ex.request_id, req.user.user_id, category, description])).rows[0];
      await createNotification(client, { userId: req.user.user_id === ex.borrower_id ? ex.owner_id : ex.borrower_id, title: `Issue reported on ${ex.transaction_code}`, body: `Category: ${category}. Credits remain paused until reviewed.`, link: `#exchange/${ex.request_id}` });
      const admins = await client.query(`SELECT user_id FROM users WHERE role = 'admin' AND account_status = 'active'`);
      for (const a of admins.rows) await createNotification(client, { userId: a.user_id, title: `New Issue ${iss.issue_code}`, body: `${req.user.full_name} reported ${category} on ${ex.transaction_code}.`, link: `#admin/issues` });
      await logAudit(client, { actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: req.user.role, action: 'ISSUE_REPORTED', targetType: 'issue', targetId: iss.issue_id, ipAddress: req.ip });
      return iss;
    });
    res.status(201).json({ message: 'Issue submitted. Held credits remain paused pending admin review.', issue });
  } catch (err) { next(err); }
});
module.exports = router;
