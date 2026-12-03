const express = require('express')
const helmet = require('helmet')
const cors = require('cors')
const pinoHttp = require('pino-http')
const env = require('./config/env')
const logger = require('./config/logger')
const health = require('./routes/health')
const me = require('./routes/me')
const { createSessionsRouter } = require('./routes/sessions')
const { createInspectorRouter } = require('./routes/inspector')
const { createResponsiveRouter } = require('./routes/responsive')
const { createVisualRouter } = require('./routes/visual')
const { createAuditRouter } = require('./routes/audit')
const { createJobsRouter } = require('./routes/jobs')
const { createRunnersRouter } = require('./routes/runners')
const { createReportsRouter } = require('./routes/reports')
const { createRunnerRegistry, createLocalAdapter } = require('./runners/registry')
const { createJobManager } = require('./jobs/manager')
const { createInspectorManager } = require('./inspector/manager')
const { createRequireAuth } = require('./middleware/requireAuth')
const { createRateLimit } = require('./middleware/rateLimit')
const { verifyToken } = require('./appwrite/verifyToken')
const { allowPrivateTargets } = require('./security/allowPrivate')

/** `verify` is injectable for tests; production uses real Appwrite JWT verification. */
function createApp({ verify = verifyToken, sessions = {}, inspector, responsive = {}, visual = {}, audit = {}, jobs = {}, reports = {} } = {}) {
  const app = express()
  const allowPrivate = allowPrivateTargets()
  const inspectorManager = inspector || createInspectorManager({ maxSessions: env.INSPECTOR_MAX_SESSIONS, allowPrivate })
  app.locals.inspector = inspectorManager
  const jobManager = jobs.manager || createJobManager({ maxRunning: env.MAX_CONCURRENT_BROWSERS, maxQueued: env.JOB_QUEUE_MAX })
  app.locals.jobs = jobManager
  const registry = jobs.registry || createRunnerRegistry({ adapters: [createLocalAdapter(jobs.runners)] })
  app.locals.runners = registry
  app.locals.verify = verify
  app.disable('x-powered-by')
  app.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false)
  app.use(helmet())
  app.use(cors({ origin: env.corsOrigins, credentials: true }))
  const smallJson = express.json({ limit: '1mb' })
  // Image comparison carries two screenshots; it gets a larger limit, but only after authentication (see below).
  app.use((req, res, next) => (req.path.startsWith('/api/visual') ? next() : smallJson(req, res, next)))
  if (env.NODE_ENV !== 'test') app.use(pinoHttp({ logger, redact: ['req.headers.authorization'] }))

  app.use('/api/health', health)

  const requireAuth = createRequireAuth(verify)
  app.use('/api', createRateLimit())
  app.use('/api/me', requireAuth, me)
  app.use('/api/sessions', requireAuth, createSessionsRouter(sessions))
  app.use('/api/inspector', requireAuth, createInspectorRouter(inspectorManager))
  app.use('/api/responsive', requireAuth, createResponsiveRouter(responsive))
  app.use('/api/audit', requireAuth, createAuditRouter(audit))
  app.use('/api/jobs', requireAuth, createJobsRouter({ manager: jobManager, registry, lookup: jobs.lookup }))
  app.use('/api/runners', requireAuth, createRunnersRouter({ registry }))
  app.use('/api/reports', requireAuth, createReportsRouter(reports))
  app.use('/api/visual', requireAuth, express.json({ limit: '50mb' }), createVisualRouter(visual))

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }))
  app.use((err, _req, res, _next) => {
    logger.error(err)
    res.status(err.status || 500).json({ error: env.NODE_ENV === 'production' ? 'Internal error' : err.message })
  })
  return app
}

module.exports = { createApp }
