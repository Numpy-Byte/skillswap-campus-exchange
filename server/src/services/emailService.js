const nodemailer = require('nodemailer');
const env = require('../config/env');
const db = require('../config/db');
let transporter = null;
if (env.smtp.host && env.smtp.user) {
  transporter = nodemailer.createTransport({
    host: env.smtp.host, port: env.smtp.port, secure: env.smtp.secure,
    auth: { user: env.smtp.user, pass: env.smtp.pass },
  });
}
async function sendEmail({ to, subject, text, html }) {
  let sentVia = 'console';
  if (transporter) {
    try { await transporter.sendMail({ from: env.smtp.from, to, subject, text, html: html || text }); sentVia = 'smtp'; }
    catch (err) { console.error('SMTP error:', err.message); sentVia = 'fallback'; }
  } else if (env.nodeEnv !== 'test') {
    console.log(`[SkillSwap Email -> ${to}] ${subject}\n${text}`);
  }
  try { await db.query(`INSERT INTO email_outbox (recipient, subject, body, sent_via) VALUES ($1, $2, $3, $4)`, [to, subject, text, sentVia]); } catch (_) {}
  return { sentVia };
}
module.exports = { sendEmail };
