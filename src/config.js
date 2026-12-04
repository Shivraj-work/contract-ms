const path = require('path');

const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

function getDataDir() {
  if (process.env.DATA_DIR) {
    return path.resolve(process.env.DATA_DIR);
  }
  if (IS_VERCEL) {
    return '/tmp/contract-ms-data';
  }
  return path.join(process.cwd(), 'data');
}

const DEFAULT_SETTINGS = {
  alertLeadDays: [90, 60, 30],
  signatureReminderDays: 7,
  sessionTimeoutMinutes: 120,
  maxLoginAttempts: 5,
  lockoutMinutes: 15,
  maxUploadSizeMb: 25,
  allowedExtensions: ['.pdf', '.docx', '.doc', '.txt', '.xlsx', '.csv', '.png', '.jpg', '.jpeg'],
  smtp: {
    enabled: false,
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'cms-noreply@company.local'
  },
  timezone: 'Asia/Kolkata'
};

module.exports = {
  IS_VERCEL,
  PORT: Number(process.env.PORT || 3000),
  getDataDir,
  SESSION_SECRET: process.env.SESSION_SECRET || 'cms-local-dev-secret-change-in-production-2026',
  DEFAULT_SETTINGS
};
