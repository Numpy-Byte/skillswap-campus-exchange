const db = require('../config/db');
async function logAudit(clientOrPool, { actorId = null, actorEmail = null, actorRole = null, action, targetType, targetId = null, reason = '', metadata = {}, ipAddress = null }) {
  const runner = clientOrPool || db;
  await runner.query(
    `INSERT INTO audit_logs (actor_id, actor_email, actor_role, action, target_type, target_id, reason, metadata, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
    [actorId, actorEmail, actorRole, action, targetType, targetId ? String(targetId) : null, reason || '', JSON.stringify(metadata || {}), ipAddress]
  );
}
module.exports = { logAudit };
