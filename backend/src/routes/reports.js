const { Router } = require('express')
const pLimitModule = require('p-limit')
const { createRateLimit } = require('../middleware/rateLimit')
const { reportSchema, renderPdf } = require('../reports/render')
const logger = require('../config/logger')

const pLimit = pLimitModule.default || pLimitModule
const MAX_QUEUED = 4

/** `render` is injectable so route tests do not need a browser. */
function createReportsRouter({ render = renderPdf } = {}) {
  const router = Router()
  const byUser = (req) => req.user?.id || req.ip
  const limit = createRateLimit({ points: 8, durationSec: 60, key: byUser })
  const slots = pLimit(2) // PDF rendering is real browser work: bounded and queued
  const active = new Set()

  router.post('/pdf', async (req, res) => {
    const parsed = reportSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid report data' })
    const allowed = await new Promise((resolve) => {
      Promise.resolve(limit(req, res, () => resolve(true))).then(() => resolve(false))
    })
    if (!allowed || res.headersSent) return
    const userId = byUser(req)
    if (active.has(userId)) return res.status(429).json({ error: 'A report is already being generated for your account.' })
    if (slots.activeCount + slots.pendingCount >= 2 + MAX_QUEUED) return res.status(503).json({ error: 'The report generator is busy. Try again in a moment.' })
    active.add(userId)
    try {
      const pdf = await slots(() => render(parsed.data))
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="browzly-report.pdf"', 'Cache-Control': 'no-store', 'Content-Length': String(pdf.length) })
      res.end(pdf)
    } catch (err) {
      logger.error({ err }, 'report rendering failed')
      if (!res.headersSent) res.status(500).json({ error: 'The report could not be generated' })
    } finally {
      active.delete(userId)
    }
  })

  return router
}

module.exports = { createReportsRouter }
