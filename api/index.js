const { createApp } = require('../src/app');

const app = createApp();

module.exports = async (req, res) => {
  await app.locals.services.ensureReady();
  return app(req, res);
};
