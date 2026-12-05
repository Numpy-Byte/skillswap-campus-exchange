const express = require('express');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');
const { sanitizeText, isValidUuid } = require('../middleware/validate');
const { uploadEvidence } = require('../middleware/upload');
const { evaluateActivityEligibility } = require('../services/earnService');
const { logAudit } = require('../services/auditService');
const router = express.Router();

router.use(requireAuth);

// List published activities with per-student eligibility, status, and summary stats
router.get('/activities', async (req, res, next) => {
  try {
    const q = sanitizeText(req.query.q || '', 120);
    const category = sanitizeText(req.query.category || '', 80);
    const type = (req.query.type || 'all').toLowerCase();

    const where = [`status = 'published'`];
    const params = [];
    if (q) {
      params.push(`%${q}%`);
      where.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length} OR category ILIKE $${params.length})`);
    }
    if (category && category !== 'all') {
      params.push(category);
      where.push(`category = $${params.length}`);
    }
    if (['one_time', 'repeatable'].includes(type)) {
      params.push(type);
      where.push(`participation_type = $${params.length}`);
    }

    const [actsRes, categoriesRes, recentEarnedRes, statsRes] = await Promise.all([
      db.query(`SELECT * FROM earn_activities WHERE ${where.join(' AND ')} ORDER BY created_at DESC`, params),
      db.query(`SELECT DISTINCT category FROM earn_activities WHERE status = 'published' ORDER BY category ASC`),
      db.query(
        `SELECT ct.txn_id, ct.amount, ct.description, ct.created_at, ea.title AS activity_title, asub.submission_code
         FROM credit_transactions ct
         LEFT JOIN activity_submissions asub ON asub.submission_id = ct.earn_submission_id
         LEFT JOIN earn_activities ea ON ea.activity_id = asub.activity_id
         WHERE ct.user_id = $1 AND ct.type = 'Earned'
         ORDER BY ct.created_at DESC LIMIT 8`,
        [req.user.user_id]
      ),
      db.query(
        `SELECT
           COALESCE(SUM(credits_awarded) FILTER (WHERE status IN ('approved','completed')), 0)::INTEGER AS total_earned,
           COUNT(*) FILTER (WHERE status IN ('approved','completed'))::INTEGER AS completed_count,
           COUNT(*) FILTER (WHERE status = 'pending_review')::INTEGER AS pending_count
         FROM activity_submissions
         WHERE student_id = $1`,
        [req.user.user_id]
      ),
    ]);

    const enriched = await Promise.all(
      actsRes.rows.map(async (act) => {
        const elig = await evaluateActivityEligibility(db, act, req.user.user_id);
        return { ...act, ...elig };
      })
    );

    res.json({
      activities: enriched,
      categories: categoriesRes.rows.map(r => r.category),
      recentEarned: recentEarnedRes.rows,
      summary: statsRes.rows[0],
      creditBalance: req.user.credit_balance,
    });
  } catch (err) { next(err); }
});

// Get single activity detail + student's submission history for it
router.get('/activities/:id', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid activity ID' });
    const act = (await db.query(`SELECT * FROM earn_activities WHERE activity_id = $1`, [req.params.id])).rows[0];
    if (!act || (act.status !== 'published' && req.user.role !== 'admin')) {
      return res.status(404).json({ error: 'Activity not found' });
    }
    const [elig, history] = await Promise.all([
      evaluateActivityEligibility(db, act, req.user.user_id),
      db.query(
        `SELECT submission_id, submission_code, status, evidence_text, evidence_url, evidence_file_name,
                credits_awarded, rejection_reason, reviewed_at, submitted_at, created_at, updated_at
         FROM activity_submissions
         WHERE activity_id = $1 AND student_id = $2
         ORDER BY created_at DESC`,
        [act.activity_id, req.user.user_id]
      ),
    ]);
    res.json({ activity: { ...act, ...elig }, submissions: history.rows });
  } catch (err) { next(err); }
});

// Start / participate in an activity (creates in_progress record)
router.post('/activities/:id/participate', async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid activity ID' });
    const result = await db.withTransaction(async (client) => {
      const act = (await client.query(`SELECT * FROM earn_activities WHERE activity_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!act || act.status !== 'published') {
        const e = new Error('Activity is not available'); e.statusCode = 404; throw e;
      }
      const elig = await evaluateActivityEligibility(client, act, req.user.user_id);
      if (elig.activeSubmission) return elig.activeSubmission;
      if (!elig.eligible) {
        const e = new Error(elig.reason || 'You are not eligible to participate in this activity.');
        e.statusCode = 409; throw e;
      }
      const sub = (await client.query(
        `INSERT INTO activity_submissions (activity_id, student_id, status)
         VALUES ($1, $2, 'in_progress') RETURNING *`,
        [act.activity_id, req.user.user_id]
      )).rows[0];
      await logAudit(client, {
        actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: req.user.role,
        action: 'EARN_ACTIVITY_STARTED', targetType: 'earn_submission', targetId: sub.submission_id,
        metadata: { activityId: act.activity_id, title: act.title }, ipAddress: req.ip,
      });
      return sub;
    });
    res.status(201).json({ message: 'Activity started! Submit your evidence when ready.', submission: result });
  } catch (err) { next(err); }
});

// Submit completion evidence for administrator review (never awards credits directly)
router.post('/activities/:id/submit', uploadEvidence.single('evidenceFile'), async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) return res.status(400).json({ error: 'Invalid activity ID' });
    const evidenceText = sanitizeText(req.body.evidenceText || '', 3000);
    const evidenceUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const evidenceFileName = req.file ? sanitizeText(req.file.originalname || '', 255) : null;

    const submission = await db.withTransaction(async (client) => {
      const act = (await client.query(`SELECT * FROM earn_activities WHERE activity_id = $1 FOR UPDATE`, [req.params.id])).rows[0];
      if (!act || act.status !== 'published') {
        const e = new Error('Activity is not available for submissions.'); e.statusCode = 404; throw e;
      }
      if (act.evidence_required && evidenceText.length < 10 && !evidenceUrl) {
        const e = new Error('Please provide a description (min 10 chars) or upload supporting evidence.');
        e.statusCode = 400; throw e;
      }

      const elig = await evaluateActivityEligibility(client, act, req.user.user_id);
      if (!elig.eligible) {
        const e = new Error(elig.reason || 'You are not eligible to submit for this activity.');
        e.statusCode = 409; throw e;
      }

      let sub;
      if (elig.activeSubmission && elig.activeSubmission.status === 'in_progress') {
        sub = (await client.query(
          `UPDATE activity_submissions
           SET status = 'pending_review', evidence_text = $1,
               evidence_url = COALESCE($2, evidence_url),
               evidence_file_name = COALESCE($3, evidence_file_name),
               submitted_at = NOW(), updated_at = NOW()
           WHERE submission_id = $4 RETURNING *`,
          [evidenceText, evidenceUrl, evidenceFileName, elig.activeSubmission.submission_id]
        )).rows[0];
      } else {
        sub = (await client.query(
          `INSERT INTO activity_submissions (activity_id, student_id, status, evidence_text, evidence_url, evidence_file_name, submitted_at)
           VALUES ($1, $2, 'pending_review', $3, $4, $5, NOW()) RETURNING *`,
          [act.activity_id, req.user.user_id, evidenceText, evidenceUrl, evidenceFileName]
        )).rows[0];
      }

      await logAudit(client, {
        actorId: req.user.user_id, actorEmail: req.user.university_email, actorRole: req.user.role,
        action: 'EARN_SUBMISSION_SUBMITTED', targetType: 'earn_submission', targetId: sub.submission_id,
        metadata: { activityId: act.activity_id, submissionCode: sub.submission_code }, ipAddress: req.ip,
      });
      return sub;
    });

    res.status(201).json({
      message: 'Submission received and placed in Pending Review. Credits will be awarded after administrator approval.',
      submission,
    });
  } catch (err) { next(err); }
});

// List all submissions by the current student
router.get('/submissions', async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT asub.*, ea.title AS activity_title, ea.category, ea.credit_reward, ea.participation_type
       FROM activity_submissions asub
       JOIN earn_activities ea ON ea.activity_id = asub.activity_id
       WHERE asub.student_id = $1
       ORDER BY asub.updated_at DESC`,
      [req.user.user_id]
    );
    res.json({ submissions: rows.rows });
  } catch (err) { next(err); }
});

module.exports = router;
