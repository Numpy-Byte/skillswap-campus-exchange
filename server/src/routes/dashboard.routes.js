const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const [lCount, activity, pendingIn] = await Promise.all([
      db.query(`SELECT COUNT(*)::INTEGER AS count FROM listings WHERE status = 'active'`),
      db.query(
        `SELECT er.request_id, er.transaction_code, er.status, er.credit_value, er.updated_at, er.borrower_id, er.owner_id,
                l.title AS listing_title, l.type AS listing_type, uo.full_name AS owner_name, ub.full_name AS borrower_name
         FROM exchange_requests er JOIN listings l ON l.listing_id = er.listing_id
         JOIN users uo ON uo.user_id = er.owner_id JOIN users ub ON ub.user_id = er.borrower_id
         WHERE er.borrower_id = $1 OR er.owner_id = $1 ORDER BY er.updated_at DESC LIMIT 5`,
        [req.user.user_id]
      ),
      db.query(`SELECT COUNT(*)::INTEGER AS count FROM exchange_requests WHERE owner_id = $1 AND status = 'pending'`, [req.user.user_id]),
    ]);
    res.json({ greetingName: req.user.full_name.split(' ')[0], availableListings: lCount.rows[0].count, creditBalance: req.user.credit_balance, pendingIncoming: pendingIn.rows[0].count, recentActivity: activity.rows });
  } catch (err) { next(err); }
});
module.exports = router;
