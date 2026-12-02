const { Router } = require('express')
const { z } = require('zod')
const env = require('../config/env')
const { createRateLimit } = require('../middleware/rateLimit')
const { assertSafeUrl, MAX_URL_LENGTH } = require('../security/urlGuard')
const { probeEngines, ENGINE_IDS } = require('../browser/engines')
const { runSession } = require('../browser/runner')

const runSchema = z.object({
  url: z.string().max(MAX_URL_LENGTH),
  engines: z.array(z.enum(ENGINE_IDS)).min(1).max(ENGINE_IDS.length),
  viewport: z.object({
    width: z.number().int().min(200).max(4000),
    height: z.number().int().min(200).max(4000),
  }),
  fullPage: z.boolean().optional(),
  observeMs: z.number().int().min(0).max(10000).optional(), // extra time to watch for late errors and requests
  screenshot: z.boolean().optional(),
})

// Private targets are a local-development convenience only and can never be enabled in production.
const allowPrivate = () => env.ALLOW_PRIVATE_TARGETS && env.NODE_ENV !== 'production'

/** `deps` is injectable so route tests do not need real browsers or DNS. */
function createSessionsRouter({ run = runSession, probe = probeEngines, lookup } = {}) {
  const router = Router()
  const byUser = (req) => req.user?.id || req.ip
  const runLimit = createRateLimit({ points: 12, durationSec: 60, key: byUser })
  const active = new Set() // one running test per user: bounds browser resource use

  router.get('/engines', async (_req, res, next) => {
    try {
      res.json(await probe())
    } catch (err) {
      next(err)
    }
  })

  router.post('/validate-url', async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url : ''
    try {
      const normalized = await assertSafeUrl(url, { allowPrivate: allowPrivate(), lookup })
      res.json({ ok: true, url: normalized })
    } catch (err) {
      res.status(err.status === 400 ? 422 : 500).json({ ok: false, code: err.code || 'error', error: err.status === 400 ? err.message : 'Could not validate the URL' })
    }
  })

  router.post('/run', async (req, res, next) => {
    const parsed = runSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request: check the URL, engines and viewport' })
    const userId = byUser(req)
    // Requests refused by validation cost nothing, so only runs that would launch a browser count against the budget.
    try {
      await assertSafeUrl(parsed.data.url, { allowPrivate: allowPrivate(), lookup })
    } catch (err) {
      if (err.status === 400) return res.status(422).json({ error: err.message, code: err.code })
      return next(err)
    }
    const allowed = await new Promise((resolve) => {
      Promise.resolve(runLimit(req, res, () => resolve(true))).then(() => resolve(false)) // resolves false if the limiter answered 429 itself
    })
    if (!allowed || res.headersSent) return
    if (active.has(userId)) return res.status(429).json({ error: 'A test is already running for your account. Wait for it to finish.' })

    const ac = new AbortController()
    const onClose = () => {
      if (!res.writableEnded) ac.abort() // client navigated away or cancelled: release the browser
    }
    res.on('close', onClose)
    active.add(userId)
    try {
      const { url, engines, viewport, fullPage, observeMs, screenshot } = parsed.data
      const out = await run({
        url, engines: [...new Set(engines)], viewport, fullPage, observeMs, screenshot,
        maxConcurrent: env.MAX_CONCURRENT_BROWSERS,
        allowPrivate: allowPrivate(),
        signal: ac.signal,
        lookup,
      })
      res.json(out)
    } catch (err) {
      next(err)
    } finally {
      active.delete(userId)
      res.off('close', onClose)
    }
  })

  return router
}

module.exports = { createSessionsRouter, runSchema }
