const db = require('../config/db');
const { sendEmail } = require('./emailService');
async function createNotification(clientOrPool, { userId, title, body, link = '', sendMail = false }) {
  const runner = clientOrPool || db;
  await runner.query(`INSERT INTO notifications (user_id, title, body, link) VALUES ($1, $2, $3, $4)`, [userId, title, body, link]);
  if (sendMail) {
    const u = (await runner.query(`SELECT university_email, notify_email FROM users WHERE user_id = $1`, [userId])).rows[0];
    if (u && u.notify_email) sendEmail({ to: u.university_email, subject: `SkillSwap: ${title}`, text: `${body}${link ? `\n\n${link}` : ''}` }).catch(() => {});
  }
}
module.exports = { createNotification };
