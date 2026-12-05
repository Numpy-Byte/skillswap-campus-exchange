class CreditError extends Error {
  constructor(message, statusCode = 400, code = 'CREDIT_ERROR') {
    super(message); this.statusCode = statusCode; this.code = code;
  }
}

async function grantWelcomeBonus(client, userId, amount) {
  if (amount <= 0) return null;
  const ex = await client.query(`SELECT txn_id FROM credit_transactions WHERE user_id = $1 AND type = 'Bonus' AND request_id IS NULL LIMIT 1`, [userId]);
  if (ex.rows.length) return null;
  const u = await client.query(`SELECT credit_balance FROM users WHERE user_id = $1 FOR UPDATE`, [userId]);
  if (!u.rows.length) throw new CreditError('User not found', 404);
  const newBal = u.rows[0].credit_balance + amount;
  await client.query(`UPDATE users SET credit_balance = $1, updated_at = NOW() WHERE user_id = $2`, [newBal, userId]);
  return (await client.query(
    `INSERT INTO credit_transactions (user_id, request_id, type, amount, balance_after, description)
     VALUES ($1, NULL, 'Bonus', $2, $3, 'Welcome campus credit bonus upon email verification') RETURNING *`,
    [userId, amount, newBal]
  )).rows[0];
}

async function holdCredits(client, { borrowerId, requestId, amount, description }) {
  if (amount <= 0) throw new CreditError('Hold amount must be positive');
  const dup = await client.query(`SELECT txn_id FROM credit_transactions WHERE request_id = $1 AND type = 'Hold'`, [requestId]);
  if (dup.rows.length) throw new CreditError('Credits are already held for this exchange', 409, 'DUPLICATE_HOLD');
  const u = await client.query(`SELECT credit_balance FROM users WHERE user_id = $1 FOR UPDATE`, [borrowerId]);
  if (!u.rows.length) throw new CreditError('Borrower not found', 404);
  if (u.rows[0].credit_balance < amount) throw new CreditError(`Insufficient credits (${u.rows[0].credit_balance} available, ${amount} required)`, 400, 'INSUFFICIENT_CREDITS');
  const newBal = u.rows[0].credit_balance - amount;
  await client.query(`UPDATE users SET credit_balance = $1, updated_at = NOW() WHERE user_id = $2`, [newBal, borrowerId]);
  return (await client.query(
    `INSERT INTO credit_transactions (user_id, request_id, type, amount, balance_after, description)
     VALUES ($1, $2, 'Hold', $3, $4, $5) RETURNING *`,
    [borrowerId, requestId, -amount, newBal, description || 'Credits held upon acceptance']
  )).rows[0];
}

async function releaseCredits(client, { ownerId, requestId, amount, description }) {
  if (amount <= 0) throw new CreditError('Release amount must be positive');
  const hold = await client.query(`SELECT txn_id FROM credit_transactions WHERE request_id = $1 AND type = 'Hold'`, [requestId]);
  if (!hold.rows.length) throw new CreditError('No active credit hold exists for this exchange', 409, 'NO_HOLD');
  const settled = await client.query(`SELECT type FROM credit_transactions WHERE request_id = $1 AND type IN ('Release', 'Refund')`, [requestId]);
  if (settled.rows.length) throw new CreditError(`Exchange credits already settled (${settled.rows[0].type})`, 409, 'ALREADY_SETTLED');
  const u = await client.query(`SELECT credit_balance FROM users WHERE user_id = $1 FOR UPDATE`, [ownerId]);
  if (!u.rows.length) throw new CreditError('Owner not found', 404);
  const newBal = u.rows[0].credit_balance + amount;
  await client.query(`UPDATE users SET credit_balance = $1, updated_at = NOW() WHERE user_id = $2`, [newBal, ownerId]);
  return (await client.query(
    `INSERT INTO credit_transactions (user_id, request_id, type, amount, balance_after, description)
     VALUES ($1, $2, 'Release', $3, $4, $5) RETURNING *`,
    [ownerId, requestId, amount, newBal, description || 'Held credits released to owner']
  )).rows[0];
}

async function refundCredits(client, { borrowerId, requestId, amount, description }) {
  if (amount <= 0) throw new CreditError('Refund amount must be positive');
  const hold = await client.query(`SELECT txn_id FROM credit_transactions WHERE request_id = $1 AND type = 'Hold'`, [requestId]);
  if (!hold.rows.length) return null;
  const settled = await client.query(`SELECT type FROM credit_transactions WHERE request_id = $1 AND type IN ('Release', 'Refund')`, [requestId]);
  if (settled.rows.length) throw new CreditError(`Exchange credits already settled (${settled.rows[0].type})`, 409, 'ALREADY_SETTLED');
  const u = await client.query(`SELECT credit_balance FROM users WHERE user_id = $1 FOR UPDATE`, [borrowerId]);
  if (!u.rows.length) throw new CreditError('Borrower not found', 404);
  const newBal = u.rows[0].credit_balance + amount;
  await client.query(`UPDATE users SET credit_balance = $1, updated_at = NOW() WHERE user_id = $2`, [newBal, borrowerId]);
  return (await client.query(
    `INSERT INTO credit_transactions (user_id, request_id, type, amount, balance_after, description)
     VALUES ($1, $2, 'Refund', $3, $4, $5) RETURNING *`,
    [borrowerId, requestId, amount, newBal, description || 'Held credits refunded to borrower']
  )).rows[0];
}

async function adminAdjustCredits(client, { adminId, userId, amount, reason }) {
  if (!Number.isInteger(amount) || amount === 0) throw new CreditError('Adjustment amount must be a non-zero integer');
  if (!reason || reason.trim().length < 5) throw new CreditError('Reason (min 5 chars) is required');
  const u = await client.query(`SELECT credit_balance FROM users WHERE user_id = $1 FOR UPDATE`, [userId]);
  if (!u.rows.length) throw new CreditError('User not found', 404);
  const newBal = u.rows[0].credit_balance + amount;
  if (newBal < 0) throw new CreditError('Adjustment would cause a negative balance (violates SR-1)');
  await client.query(`UPDATE users SET credit_balance = $1, updated_at = NOW() WHERE user_id = $2`, [newBal, userId]);
  return (await client.query(
    `INSERT INTO credit_transactions (user_id, request_id, type, amount, balance_after, description, created_by)
     VALUES ($1, NULL, 'Adjustment', $2, $3, $4, $5) RETURNING *`,
    [userId, amount, newBal, `Admin adjustment: ${reason.trim()}`, adminId]
  )).rows[0];
}

async function awardActivityCredits(client, { studentId, submissionId, activityTitle, amount, adminId }) {
  if (!Number.isInteger(amount) || amount <= 0) throw new CreditError('Reward amount must be a positive integer');
  const dup = await client.query(
    `SELECT txn_id FROM credit_transactions WHERE earn_submission_id = $1 AND type = 'Earned'`,
    [submissionId]
  );
  if (dup.rows.length) throw new CreditError('Credits have already been awarded for this submission', 409, 'DUPLICATE_REWARD');
  const u = await client.query(`SELECT credit_balance FROM users WHERE user_id = $1 FOR UPDATE`, [studentId]);
  if (!u.rows.length) throw new CreditError('Student not found', 404);
  const newBal = u.rows[0].credit_balance + amount;
  await client.query(`UPDATE users SET credit_balance = $1, updated_at = NOW() WHERE user_id = $2`, [newBal, studentId]);
  return (await client.query(
    `INSERT INTO credit_transactions (user_id, request_id, earn_submission_id, type, amount, balance_after, description, created_by)
     VALUES ($1, NULL, $2, 'Earned', $3, $4, $5, $6) RETURNING *`,
    [studentId, submissionId, amount, newBal, `Earned ${amount} credits – ${activityTitle}`, adminId || null]
  )).rows[0];
}

async function reconcileLedger(clientOrPool) {
  const res = await clientOrPool.query(`
    SELECT u.user_id, u.full_name, u.university_email, u.credit_balance AS stored_balance,
           COALESCE(SUM(ct.amount), 0)::INTEGER AS ledger_sum,
           (u.credit_balance - COALESCE(SUM(ct.amount), 0))::INTEGER AS discrepancy
    FROM users u LEFT JOIN credit_transactions ct ON ct.user_id = u.user_id
    GROUP BY u.user_id, u.full_name, u.university_email, u.credit_balance
    HAVING u.credit_balance <> COALESCE(SUM(ct.amount), 0)
  `);
  return { consistent: res.rows.length === 0, discrepancyCount: res.rows.length, discrepancies: res.rows };
}

module.exports = { CreditError, grantWelcomeBonus, holdCredits, releaseCredits, refundCredits, adminAdjustCredits, awardActivityCredits, reconcileLedger };
