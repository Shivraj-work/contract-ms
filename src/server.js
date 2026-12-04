const { PORT } = require('./config');
const { createApp } = require('./app');

async function start() {
  const app = createApp();
  await app.locals.services.ensureReady();

  // Background daily scheduler for alerts & expiry checks (Section 12.1)
  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
  const timer = setInterval(() => {
    app.locals.services.lifecycleService.runDailySweep().catch((err) => {
      console.error('[Scheduler Error]', err);
    });
  }, SIX_HOURS_MS);
  timer.unref();

  app.listen(PORT, () => {
    console.log(`Contract Management System (CMS) running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
