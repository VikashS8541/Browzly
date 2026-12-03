const { RateLimiterMemory } = require('rate-limiter-flexible')

/**
 * Per-IP limiter. In-memory, so it is per process; swap for a Redis limiter when scaling out.
 * `trust proxy` must be configured on the app so req.ip is the real client behind Render's proxy.
 */
function createRateLimit({ points = 120, durationSec = 60, key = (req) => req.ip } = {}) {
  const limiter = new RateLimiterMemory({ points, duration: durationSec })
  return async function rateLimit(req, res, next) {
    try {
      await limiter.consume(key(req))
      next()
    } catch (rej) {
      res.set('Retry-After', String(Math.ceil((rej.msBeforeNext || 1000) / 1000)))
      res.status(429).json({ error: 'Too many requests, slow down' })
    }
  }
}

/** The key for per-user limits: the signed-in user, else the client address. */
const userKey = (req) => req.user?.id || req.ip

/**
 * Spends one point of a limiter inside a route handler. Resolves true when the request may continue;
 * false when the limiter already answered 429 itself.
 */
function passesLimit(limit, req, res) {
  return new Promise((resolve) => {
    Promise.resolve(limit(req, res, () => resolve(true))).then(() => resolve(false))
  })
}

module.exports = { createRateLimit, userKey, passesLimit }
