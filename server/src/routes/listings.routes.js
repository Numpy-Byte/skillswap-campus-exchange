const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { uploadListingPhoto } = require('../middleware/upload');
const { sanitizeText, isValidUuid } = require('../middleware/validate');
const { getSetting } = require('../services/settingsService');
const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const type = (req.query.type || 'all').toLowerCase();
    const q = sanitizeText(req.query.q || '', 120);
    const category = sanitizeText(req.query.category || '', 100);
    const subject = sanitizeText(req.query.subject || '', 100);
    const availability = sanitizeText(req.query.availability || '', 100);
    const sort = (req.query.sort || (q ? 'relevance' : 'recent')).toLowerCase();
    const where = [`l.status = 'active'`]; const params = [];
    if (type === 'asset' || type === 'skill') { params.push(type); where.push(`l.type = $${params.length}`); }
    if (category && category.toLowerCase() !== 'all') { params.push(category); where.push(`LOWER(l.category) = LOWER($${params.length})`); }
    if (subject && subject.toLowerCase() !== 'all') { params.push(subject); where.push(`(LOWER(l.subject) = LOWER($${params.length}) OR LOWER(l.category) = LOWER($${params.length}))`); }
    if (availability && availability.toLowerCase() !== 'any') { params.push(`%${availability}%`); where.push(`l.availability ILIKE $${params.length}`); }
    if (q) { params.push(`%${q}%`); const i = params.length; where.push(`(l.title ILIKE $${i} OR l.category ILIKE $${i} OR l.subject ILIKE $${i} OR l.description ILIKE $${i} OR l.tagline ILIKE $${i})`); }
    let orderBy = 'l.created_at DESC';
    if (sort === 'credits_asc') orderBy = 'l.credit_value ASC, l.created_at DESC';
    else if (sort === 'credits_desc') orderBy = 'l.credit_value DESC, l.created_at DESC';
    else if (sort === 'relevance' && q) { params.push(`%${q}%`); const r = params.length; orderBy = `CASE WHEN l.title ILIKE $${r} THEN 0 WHEN l.category ILIKE $${r} THEN 1 ELSE 2 END, l.created_at DESC`; }
    const [rows, cats] = await Promise.all([
      db.query(`SELECT l.listing_id, l.owner_id, l.type, l.title, l.tagline, l.category, l.subject, l.description, l.credit_value, l.pricing_unit, l.availability, l.pickup_location, l.campus, l.photo_url, l.status, l.created_at,
                       u.full_name AS owner_name, u.department AS owner_department, u.is_verified AS owner_verified,
                       EXISTS(SELECT 1 FROM exchange_requests er WHERE er.listing_id = l.listing_id AND er.status IN ('accepted','borrowed')) AS is_currently_borrowed
                FROM listings l JOIN users u ON u.user_id = l.owner_id WHERE ${where.join(' AND ')} ORDER BY ${orderBy}`, params),
      db.query(`SELECT DISTINCT category FROM listings WHERE status = 'active' ORDER BY category ASC`),
    ]);
    res.json({ count: rows.rows.length, listings: rows.rows, categories: cats.rows.map(c => c.category) });
  } catch (err) { next(err); }
});

router.get('/mine', requireAuth, async (req, res, next) => {
  try {
    const r = await db.query(
      `SELECT l.*, (SELECT COUNT(*)::INTEGER FROM exchange_requests er WHERE er.listing_id = l.listing_id AND er.status = 'pending') AS pending_requests,
              EXISTS(SELECT 1 FROM exchange_requests er WHERE er.listing_id = l.listing_id AND er.status IN ('accepted','borrowed')) AS is_currently_borrowed
       FROM listings l WHERE l.owner_id = $1 AND l.status <> 'removed' ORDER BY l.created_at DESC`, [req.user.user_id]);
    res.json({ listings: r.rows });
  } catch (err) { next(err); }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid listing ID' });
    const l = (await db.query(
      `SELECT l.*, u.full_name AS owner_name, u.department AS owner_department, u.university AS owner_university,
              u.is_verified AS owner_verified, u.show_department AS owner_show_department,
              EXISTS(SELECT 1 FROM exchange_requests er WHERE er.listing_id = l.listing_id AND er.status IN ('accepted','borrowed')) AS is_currently_borrowed
       FROM listings l JOIN users u ON u.user_id = l.owner_id WHERE l.listing_id = $1`, [req.params.id]
    )).rows[0];
    if (!l || (l.status === 'removed' && req.user.role !== 'admin')) return res.status(404).json({ error: 'Listing not found' });
    if (l.status === 'hidden' && l.owner_id !== req.user.user_id && req.user.role !== 'admin') return res.status(404).json({ error: 'Listing unavailable' });
    res.json({
      listing: { ...l, owner_department: l.owner_show_department ? l.owner_department : 'Verified Student' },
      isOwner: l.owner_id === req.user.user_id, isAvailable: l.status === 'active' && !l.is_currently_borrowed,
      currentBalance: req.user.credit_balance, projectedBalance: req.user.credit_balance - l.credit_value,
    });
  } catch (err) { next(err); }
});

router.post('/', requireAuth, uploadListingPhoto.single('photo'), async (req, res, next) => {
  try {
    const type = (req.body.type || 'asset').toLowerCase();
    if (!['asset', 'skill'].includes(type)) return res.status(400).json({ error: 'Type must be asset or skill.' });
    const title = sanitizeText(req.body.title, 160), category = sanitizeText(req.body.category, 100),
          availability = sanitizeText(req.body.availability, 160), description = sanitizeText(req.body.description, 2000);
    const creditValue = parseInt(req.body.creditValue, 10);
    const maxCredits = Number(await getSetting('max_listing_credits')) || 500;
    if (!title || !category || !availability || !description) return res.status(400).json({ error: 'All required fields must be filled.' });
    if (!Number.isInteger(creditValue) || creditValue < 1 || creditValue > maxCredits) return res.status(400).json({ error: `Credit value must be 1–${maxCredits}.` });
    const created = (await db.query(
      `INSERT INTO listings (owner_id, type, title, tagline, category, subject, description, credit_value, pricing_unit, availability, pickup_location, campus, photo_url, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'active') RETURNING *`,
      [req.user.user_id, type, title, sanitizeText(req.body.tagline || `${category} · ${type === 'skill' ? '1:1 study session' : 'Campus asset'}`, 220),
       category, sanitizeText(req.body.subject || category, 100), description, creditValue, type === 'skill' ? 'session' : 'item',
       availability, sanitizeText(req.body.pickupLocation || 'North Campus', 160), sanitizeText(req.body.campus || 'North Campus', 120),
       req.file ? `/uploads/${req.file.filename}` : null]
    )).rows[0];
    res.status(201).json({ message: 'Listing published!', listing: created });
  } catch (err) { next(err); }
});

router.patch('/:id', requireAuth, uploadListingPhoto.single('photo'), async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid listing ID' });
    const ex = (await db.query(`SELECT * FROM listings WHERE listing_id = $1`, [req.params.id])).rows[0];
    if (!ex) return res.status(404).json({ error: 'Listing not found' });
    if (ex.owner_id !== req.user.user_id) return res.status(403).json({ error: 'Only the owner can edit this listing.' });
    if (['hidden', 'removed'].includes(ex.status)) return res.status(403).json({ error: 'Moderated listing cannot be edited.' });
    const status = req.body.status !== undefined ? req.body.status : ex.status;
    if (!['active', 'paused'].includes(status)) return res.status(400).json({ error: 'Status must be active or paused.' });
    const creditValue = req.body.creditValue !== undefined ? parseInt(req.body.creditValue, 10) : ex.credit_value;
    const upd = (await db.query(
      `UPDATE listings SET title=$1, category=$2, description=$3, availability=$4, pickup_location=$5, credit_value=$6, status=$7, photo_url=$8, updated_at=NOW() WHERE listing_id=$9 RETURNING *`,
      [req.body.title !== undefined ? sanitizeText(req.body.title, 160) : ex.title,
       req.body.category !== undefined ? sanitizeText(req.body.category, 100) : ex.category,
       req.body.description !== undefined ? sanitizeText(req.body.description, 2000) : ex.description,
       req.body.availability !== undefined ? sanitizeText(req.body.availability, 160) : ex.availability,
       req.body.pickupLocation !== undefined ? sanitizeText(req.body.pickupLocation, 160) : ex.pickup_location,
       creditValue, status, req.file ? `/uploads/${req.file.filename}` : ex.photo_url, ex.listing_id]
    )).rows[0];
    res.json({ message: 'Listing updated', listing: upd });
  } catch (err) { next(err); }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid listing ID' });
    const ex = (await db.query(`SELECT * FROM listings WHERE listing_id = $1`, [req.params.id])).rows[0];
    if (!ex) return res.status(404).json({ error: 'Listing not found' });
    if (ex.owner_id !== req.user.user_id) return res.status(403).json({ error: 'Forbidden' });
    const active = await db.query(`SELECT 1 FROM exchange_requests WHERE listing_id = $1 AND status IN ('accepted','borrowed','returned')`, [ex.listing_id]);
    if (active.rows.length) return res.status(409).json({ error: 'Cannot remove listing with an active exchange.' });
    await db.query(`UPDATE listings SET status = 'removed', updated_at = NOW() WHERE listing_id = $1`, [ex.listing_id]);
    res.json({ message: 'Listing removed' });
  } catch (err) { next(err); }
});
module.exports = router;
