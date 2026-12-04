const { verifyToken } = require('../utils/crypto');

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    cookies[key] = val;
  }
  return cookies;
}

function createAuthMiddleware(storage) {
  const attachUser = (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : null;
    const token = cookies.cms_session || bearer;
    if (!token) {
      req.user = null;
      return next();
    }
    const decoded = verifyToken(token);
    if (!decoded || !decoded.userId) {
      req.user = null;
      return next();
    }
    const user = storage.readJsonSync(`users/${decoded.userId}.json`, null);
    if (!user || user.status !== 'Active') {
      req.user = null;
      return next();
    }
    req.user = user;
    return next();
  };

  const requireAuth = (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    return next();
  };

  const requireRoles = (...roles) => (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient role permissions.' });
    }
    return next();
  };

  return { attachUser, requireAuth, requireRoles };
}

module.exports = { createAuthMiddleware, parseCookies };
