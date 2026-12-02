const http = require('http');
const env = require('./config/env');
const logger = require('./config/logger');
const { createApp } = require('./app');
const { attachRealtime } = require('./realtime/socket');
const { closeAllBrowsers } = require('./browser/engines');

const app = createApp();
const server = http.createServer(app);
const realtime = attachRealtime(server, { manager: app.locals.jobs, verify: app.locals.verify, origins: env.corsOrigins });
server.listen(env.PORT, () => logger.info(`Browzly backend listening on :${env.PORT}`));

function shutdown(signal) {
  logger.info(`${signal} received, shutting down`);
  app.locals.jobs.shutdown();
  realtime.close().finally(() => server.close(() => app.locals.inspector.closeAll().then(() => closeAllBrowsers()).finally(() => process.exit(0))));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
