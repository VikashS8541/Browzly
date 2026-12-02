const http = require('http');
const env = require('./config/env');
const logger = require('./config/logger');
const { createApp } = require('./app');
const { closeAllBrowsers } = require('./browser/engines');

const app = createApp();
const server = http.createServer(app);
server.listen(env.PORT, () => logger.info(`Browzly backend listening on :${env.PORT}`));

function shutdown(signal) {
  logger.info(`${signal} received, shutting down`);
  server.close(() => app.locals.inspector.closeAll().then(() => closeAllBrowsers()).finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
