const { Router } = require('express')
const { z } = require('zod')
const env = require('../config/env')
const { createRateLimit } = require('../middleware/rateLimit')
const { assertSafeUrl, MAX_URL_LENGTH } = require('../security/urlGuard')
const { ENGINE_IDS } = require('../browser/engines')
const { runAudit } = require('../browser/audit')

const schema = z.object({
  url: z.string().max(MAX_URL_LENGTH),
  engines: z.array(z.enum(ENGINE_IDS)).min(1).max(ENGINE_IDS.length),
  viewport: z.object({ width: z.number().int().min(200).max(4000), height: z.number().int().min(200).max(4000) }),
  checks: z.array(z.enum(['accessibility', 'performance'])).min(1).max(2),
})

const allowPrivate = () => env.ALLOW_PRIVATE_TARGETS && env.NODE_ENV !== 'production'

/** `deps` is injectable so route tests do not need real browsers. */
function createAuditRouter({ run = runAudit, lookup } = {}) {
  const router = Router()
  const byUser = (req) => req.user?.id || req.ip
  const runLimit = createRateLimit({ points: 8, durationSec: 60, key: byUser })
  const active = new Set()

  router.post('/run', async (req, res, next) => {
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request: check the URL, engines, viewport and checks' })
    const { url, engines, viewport, checks } = parsed.data
    try {
      await assertSafeUrl(url, { allowPrivate: allowPrivate(), lookup })
    } catch (err) {
      if (err.status === 400) return res.status(422).json({ error: err.message, code: err.code })
      return next(err)
    }
    const allowed = await new Promise((resolve) => {
      Promise.resolve(runLimit(req, res, () => resolve(true))).then(() => resolve(false))
    })
    if (!allowed || res.headersSent) return
    const userId = byUser(req)
    if (active.has(userId)) return res.status(429).json({ error: 'An audit is already running for your account.' })
    const ac = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) ac.abort()
    })
    active.add(userId)
    try {
      const out = await run({
        url, engines: [...new Set(engines)], viewport, checks: [...new Set(checks)],
        maxConcurrent: env.MAX_CONCURRENT_BROWSERS, allowPrivate: allowPrivate(), signal: ac.signal, lookup,
      })
      if (!res.headersSent) res.json(out)
    } catch (err) {
      next(err)
    } finally {
      active.delete(userId)
    }
  })
  return router
}

module.exports = { createAuditRouter, schema: schema }
