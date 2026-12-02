const { Router } = require('express')
const { z } = require('zod')
const env = require('../config/env')
const { createRateLimit } = require('../middleware/rateLimit')
const { assertSafeUrl, MAX_URL_LENGTH } = require('../security/urlGuard')
const { ENGINE_IDS } = require('../browser/engines')
const { runResponsive, MAX_VIEWPORTS } = require('../browser/responsive')
const { PROFILES, getProfile, publicProfile } = require('../browser/devices')

const runSchema = z.object({
  url: z.string().max(MAX_URL_LENGTH),
  engines: z.array(z.enum(ENGINE_IDS)).min(1).max(ENGINE_IDS.length),
  viewports: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        label: z.string().max(60).optional(),
        width: z.number().int().min(200).max(4000),
        height: z.number().int().min(200).max(4000),
        profileId: z.string().max(40).optional(),
      }),
    )
    .min(1)
    .max(MAX_VIEWPORTS),
  fullPage: z.boolean().optional(),
  observeMs: z.number().int().min(0).max(5000).optional(),
})

const allowPrivate = () => env.ALLOW_PRIVATE_TARGETS && env.NODE_ENV !== 'production'

/** `deps` is injectable so route tests do not need real browsers. */
function createResponsiveRouter({ run = runResponsive, lookup } = {}) {
  const router = Router()
  const byUser = (req) => req.user?.id || req.ip
  const runLimit = createRateLimit({ points: 6, durationSec: 60, key: byUser })
  const active = new Set()

  router.get('/profiles', (_req, res) => res.json({ profiles: PROFILES.map(publicProfile) }))

  router.post('/run', async (req, res, next) => {
    const parsed = runSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request: check the URL, engines and viewports' })
    const { url, engines, viewports, fullPage, observeMs } = parsed.data
    if (new Set(viewports.map((v) => v.id)).size !== viewports.length) return res.status(400).json({ error: 'Viewport ids must be unique' })
    if (viewports.some((v) => v.profileId && !getProfile(v.profileId))) return res.status(400).json({ error: 'Unknown device profile' })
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
    if (active.has(userId)) return res.status(429).json({ error: 'A responsive run is already in progress for your account.' })

    const ac = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) ac.abort()
    })
    active.add(userId)
    try {
      const out = await run({
        url, engines: [...new Set(engines)], viewports, fullPage, observeMs,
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

module.exports = { createResponsiveRouter, runSchema }
