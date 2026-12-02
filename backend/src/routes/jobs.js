const { Router } = require('express')
const env = require('../config/env')
const { createRateLimit } = require('../middleware/rateLimit')
const { assertSafeUrl } = require('../security/urlGuard')
const { createJobTypes } = require('../jobs/types')
const { JobError } = require('../jobs/manager')

const allowPrivate = () => env.ALLOW_PRIVATE_TARGETS && env.NODE_ENV !== 'production'

/** Queue, inspect, fetch and cancel test jobs. Every job belongs to its creator; other users get a 404. */
function createJobsRouter({ manager, runners, lookup } = {}) {
  const router = Router()
  const types = createJobTypes({ runners, lookup })
  const byUser = (req) => req.user?.id || req.ip
  const createLimit = createRateLimit({ points: 12, durationSec: 60, key: byUser })

  router.post('/', async (req, res, next) => {
    const def = Object.hasOwn(types, req.body?.type) ? types[req.body.type] : null
    if (!def) return res.status(400).json({ error: 'Unknown job type' })
    const parsed = def.schema.safeParse(req.body.params)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request: check the URL, engines and options' })
    const params = parsed.data
    const problem = def.validate?.(params)
    if (problem) return res.status(400).json({ error: problem })
    let url
    try {
      url = await assertSafeUrl(params.url, { allowPrivate: allowPrivate(), lookup })
    } catch (err) {
      if (err.status === 400) return res.status(422).json({ error: err.message, code: err.code })
      return next(err)
    }
    const allowed = await new Promise((resolve) => {
      Promise.resolve(createLimit(req, res, () => resolve(true))).then(() => resolve(false))
    })
    if (!allowed || res.headersSent) return
    try {
      const job = manager.submit({ userId: byUser(req), type: req.body.type, url, total: def.total(params), execute: (ctx) => def.execute(params, ctx) })
      res.status(202).json({ job })
    } catch (err) {
      if (err instanceof JobError) return res.status(err.status).json({ error: err.message, code: err.code })
      next(err)
    }
  })

  router.get('/', (req, res) => res.json({ jobs: manager.list(byUser(req)), queue: manager.stats() }))

  router.get('/:id', (req, res) => {
    const job = manager.get(byUser(req), req.params.id)
    if (!job) return res.status(404).json({ error: 'Job not found' })
    res.json({ job })
  })

  router.get('/:id/result', (req, res) => {
    const r = manager.result(byUser(req), req.params.id)
    if (!r) return res.status(404).json({ error: 'Job not found' })
    if (r.status === 'queued' || r.status === 'running') return res.status(409).json({ error: 'The job has not finished yet', status: r.status })
    if (r.status !== 'completed') return res.status(409).json({ error: `The job ${r.status} and has no result`, status: r.status })
    if (r.result == null) return res.status(410).json({ error: 'The result has expired. Run the test again.' })
    res.json(r.result)
  })

  router.post('/:id/cancel', (req, res) => {
    const job = manager.cancel(byUser(req), req.params.id)
    if (!job) return res.status(404).json({ error: 'Job not found' })
    res.json({ job })
  })

  return router
}

module.exports = { createJobsRouter }
