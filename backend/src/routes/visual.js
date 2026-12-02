const { Router } = require('express')
const { z } = require('zod')
const { createRateLimit } = require('../middleware/rateLimit')
const { compareImages, CompareError } = require('../visual/compare')

// ~16 megapixel PNGs can be several MB; base64 inflates by a third.
const MAX_B64 = 24 * 1024 * 1024

const schema = z.object({
  a: z.string().min(40).max(MAX_B64),
  b: z.string().min(40).max(MAX_B64),
  threshold: z.number().min(0).max(1).optional(),
})

/** Pure image comparison (synchronous CPU work, bounded by the megapixel cap in compare.js) of two PNGs the caller already holds. No network access, no URL is fetched here. */
function createVisualRouter({ compare = compareImages } = {}) {
  const router = Router()
  const byUser = (req) => req.user?.id || req.ip
  const limit = createRateLimit({ points: 20, durationSec: 60, key: byUser })

  router.post('/compare', limit, (req, res, next) => {
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request: send two base64 PNG images and an optional threshold between 0 and 1' })
    try {
      res.json(compare(parsed.data.a, parsed.data.b, { threshold: parsed.data.threshold ?? 0.1 }))
    } catch (err) {
      if (err instanceof CompareError) return res.status(422).json({ error: err.message })
      next(err)
    }
  })

  return router
}

module.exports = { createVisualRouter }
