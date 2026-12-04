const express = require('express');
const {
  verifyPassword,
  hashPassword,
  validatePasswordComplexity,
  signToken,
  verifyToken
} = require('../utils/crypto');

function createAuthRouter({ storage, notifications, auth }) {
  const router = express.Router();

  router.post('/login', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const users = storage.listJsonDirSync('users');
      const user = users.find((u) => u.email.toLowerCase() === email);
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
      if (user.status !== 'Active') {
        return res.status(403).json({ error: 'User account is deactivated. Contact Admin.' });
      }

      const settings = storage.getSettings();
      if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
        return res.status(423).json({
          error: `Account temporarily locked due to repeated failed logins. Try again after ${user.lockedUntil}.`
        });
      }

      if (!verifyPassword(password, user.passwordHash)) {
        const attempts = Number(user.failedLoginAttempts || 0) + 1;
        const maxAttempts = Number(settings.maxLoginAttempts || 5);
        const lockedUntil =
          attempts >= maxAttempts
            ? new Date(Date.now() + Number(settings.lockoutMinutes || 15) * 60 * 1000).toISOString()
            : null;
        await storage.writeJson(`users/${user.id}.json`, {
          ...user,
          failedLoginAttempts: attempts,
          lockedUntil
        });
        await storage.appendAuditEntry({
          userId: user.id,
          userEmail: user.email,
          action: lockedUntil ? 'LOGIN_LOCKED' : 'LOGIN_FAILED',
          recordType: 'User',
          recordId: user.id
        });
        if (lockedUntil) {
          return res.status(423).json({
            error: `Account locked after ${maxAttempts} failed attempts. Try again in ${settings.lockoutMinutes} minutes.`
          });
        }
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      // Successful login: reset counters
      const updatedUser = await storage.writeJson(`users/${user.id}.json`, {
        ...user,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date().toISOString()
      });

      const ttl = Number(settings.sessionTimeoutMinutes || 120);
      const token = signToken({ userId: updatedUser.id, role: updatedUser.role }, ttl);
      const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

      res.cookie('cms_session', token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isHttps,
        maxAge: ttl * 60 * 1000,
        path: '/'
      });

      await storage.appendAuditEntry({
        userId: updatedUser.id,
        userEmail: updatedUser.email,
        action: 'LOGIN_SUCCESS',
        recordType: 'User',
        recordId: updatedUser.id
      });

      const { passwordHash, ...safeUser } = updatedUser;
      return res.json({ user: safeUser, token });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/logout', async (req, res) => {
    if (req.user) {
      await storage.appendAuditEntry({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'LOGOUT',
        recordType: 'User',
        recordId: req.user.id
      });
    }
    res.clearCookie('cms_session', { path: '/' });
    return res.json({ ok: true });
  });

  router.get('/me', auth.requireAuth, (req, res) => {
    const { passwordHash, ...safeUser } = req.user;
    const notifs = notifications.getUserNotifications(req.user.id);
    const unreadCount = notifs.filter((n) => !n.read).length;
    return res.json({ user: safeUser, unreadNotifications: unreadCount });
  });

  router.post('/forgot-password', async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const users = storage.listJsonDirSync('users');
      const user = users.find((u) => u.email.toLowerCase() === email && u.status === 'Active');
      if (!user) {
        return res.json({
          ok: true,
          message: 'If an active account exists for that email, a reset link has been generated.'
        });
      }
      const resetToken = signToken({ purpose: 'reset', userId: user.id }, 15);
      const settings = storage.getSettings();
      await notifications.notifyUser({
        userId: user.id,
        eventType: 'password_reset',
        title: 'Password Reset Request',
        message: `Use this 15-minute reset token to set a new password: ${resetToken}`,
        sendEmail: Boolean(settings.smtp?.enabled)
      });
      await storage.appendAuditEntry({
        userId: user.id,
        userEmail: user.email,
        action: 'PASSWORD_RESET_REQUESTED',
        recordType: 'User',
        recordId: user.id
      });
      return res.json({
        ok: true,
        message: 'If an active account exists for that email, a reset link has been generated.',
        demoResetToken: settings.smtp?.enabled ? undefined : resetToken
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/reset-password', async (req, res) => {
    try {
      const { token, newPassword } = req.body || {};
      const decoded = verifyToken(token);
      if (!decoded || decoded.purpose !== 'reset' || !decoded.userId) {
        return res.status(400).json({ error: 'Invalid or expired reset token.' });
      }
      const errMsg = validatePasswordComplexity(newPassword);
      if (errMsg) return res.status(400).json({ error: errMsg });

      const user = storage.readJsonSync(`users/${decoded.userId}.json`, null);
      if (!user) return res.status(404).json({ error: 'User not found.' });

      await storage.writeJson(`users/${user.id}.json`, {
        ...user,
        passwordHash: hashPassword(newPassword),
        failedLoginAttempts: 0,
        lockedUntil: null
      });
      await storage.appendAuditEntry({
        userId: user.id,
        userEmail: user.email,
        action: 'PASSWORD_RESET_COMPLETED',
        recordType: 'User',
        recordId: user.id
      });
      return res.json({ ok: true });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  });

  return router;
}

module.exports = { createAuthRouter };
