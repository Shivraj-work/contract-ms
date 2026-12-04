const path = require('path');
const express = require('express');
const { IS_VERCEL, getDataDir } = require('./config');
const { FileStorage } = require('./storage/fileStorage');
const { SearchIndex } = require('./services/searchIndex');
const { NotificationService } = require('./services/notificationService');
const { WorkflowService } = require('./services/workflowService');
const { LifecycleService } = require('./services/lifecycleService');
const { createAuthMiddleware } = require('./middleware/auth');
const { createAuthRouter } = require('./routes/authRoutes');
const { createContractRouter } = require('./routes/contractRoutes');
const { createWorkspaceRouter } = require('./routes/workspaceRoutes');
const { createAdminRouter } = require('./routes/adminRoutes');
const { seedIfEmpty } = require('./seed/seedData');

function createApp({ dataDir = getDataDir(), autoSeed = true } = {}) {
  const app = express();
  const storage = new FileStorage(dataDir);
  const searchIndex = new SearchIndex(storage);
  const notifications = new NotificationService(storage);
  const workflowService = new WorkflowService(storage, notifications);
  const lifecycleService = new LifecycleService(storage, notifications, searchIndex);
  const auth = createAuthMiddleware(storage);

  let initPromise = null;
  async function ensureReady() {
    if (!initPromise) {
      initPromise = (async () => {
        if (autoSeed) {
          const didSeed = await seedIfEmpty(storage);
          if (didSeed) searchIndex.rebuildSync();
        }
      })();
    }
    return initPromise;
  }

  app.locals.services = {
    storage,
    searchIndex,
    notifications,
    workflowService,
    lifecycleService,
    ensureReady
  };

  // Security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Ensure seed & index ready before API calls
  app.use('/api', async (req, res, next) => {
    try {
      await ensureReady();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', auth.attachUser);

  app.get('/api/health', (req, res) => {
    const chain = storage.verifyAuditChain();
    res.json({
      ok: true,
      service: 'contract-ms',
      isVercel: IS_VERCEL,
      contractsIndexed: searchIndex.entries.size,
      auditChainValid: chain.valid,
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/auth', createAuthRouter({ storage, notifications, auth }));
  app.use(
    '/api/contracts',
    createContractRouter({ storage, searchIndex, notifications, workflowService, auth })
  );
  app.use(
    '/api',
    createWorkspaceRouter({ storage, searchIndex, notifications, lifecycleService, auth })
  );
  app.use('/api', createAdminRouter({ storage, searchIndex, notifications, auth }));

  // Static frontend (HTML, Alpine.js, Tailwind CSS)
  const publicDir = path.join(__dirname, '..', 'public');
  app.use(express.static(publicDir));

  // SPA fallback for HTML routes
  app.get(/^\/(?!api\/).*/, (req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use((err, req, res, next) => {
    console.error('[CMS Error]', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
