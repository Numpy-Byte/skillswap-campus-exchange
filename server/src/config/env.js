require('dotenv').config();
const dbUrl = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/skillswap';
module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  appUrl: process.env.APP_URL || 'http://localhost:3000',
  databaseUrl: dbUrl,
  pgSsl: process.env.PG_SSL === 'true' || dbUrl.includes('sslmode=require') || dbUrl.includes('neon.tech') || dbUrl.includes('supabase.com'),
  jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-in-production',
  sessionInactivityMinutes: parseInt(process.env.SESSION_INACTIVITY_MINUTES || '30', 10),
  loginMaxAttempts: parseInt(process.env.LOGIN_MAX_ATTEMPTS || '5', 10),
  loginLockoutMinutes: parseInt(process.env.LOGIN_LOCKOUT_MINUTES || '15', 10),
  defaultWelcomeCredits: parseInt(process.env.DEFAULT_WELCOME_CREDITS || '120', 10),
  defaultApprovedDomains: (process.env.DEFAULT_APPROVED_DOMAINS || 'northbridge.edu,iub.edu.bd').split(',').map(d => d.trim().toLowerCase()).filter(Boolean),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'SkillSwap Campus Exchange <noreply@northbridge.edu>',
  },
};
