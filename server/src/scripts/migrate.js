const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');
(async () => {
  const dir = path.join(__dirname, '../../../database/migrations');
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.sql')).sort()) {
    console.log('Running migration:', f);
    await pool.query(fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  console.log('Migrations complete.');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
