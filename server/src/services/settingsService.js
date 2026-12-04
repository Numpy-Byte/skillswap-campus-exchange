const db = require('../config/db');
const env = require('../config/env');
const DEFAULTS = { approved_domains: env.defaultApprovedDomains, welcome_credits: env.defaultWelcomeCredits, pending_expiry_hours: 48, auto_complete_hours: 48, max_listing_credits: 500 };
async function getSetting(key, clientOrPool = db) {
  const res = await clientOrPool.query(`SELECT setting_value FROM platform_settings WHERE setting_key = $1`, [key]);
  return res.rows.length ? res.rows[0].setting_value : DEFAULTS[key];
}
async function getAllSettings(clientOrPool = db) {
  const res = await clientOrPool.query(`SELECT setting_key, setting_value FROM platform_settings`);
  const merged = { ...DEFAULTS };
  for (const r of res.rows) merged[r.setting_key] = r.setting_value;
  return merged;
}
async function setSetting(key, value, adminId, clientOrPool = db) {
  await clientOrPool.query(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, NOW())
     ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [key, JSON.stringify(value), adminId]
  );
}
module.exports = { getSetting, getAllSettings, setSetting, DEFAULTS };
