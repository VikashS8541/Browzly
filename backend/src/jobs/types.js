const env = require('../config/env')
const { getProfile } = require('../browser/devices')
const { runSchema: sessionSchema } = require('../routes/sessions')
const { runSchema: responsiveSchema } = require('../routes/responsive')
const { schema: auditSchema } = require('../routes/audit')

const allowPrivate = () => env.ALLOW_PRIVATE_TARGETS && env.NODE_ENV !== 'production'
const uniq = (a) => [...new Set(a)]

/**
 * The kinds of job a user can queue. Each reuses the validation schema of its synchronous endpoint, so a job can
 * never carry options the endpoint would reject. The adapter that runs it comes from the runner registry.
 */
function createJobTypes({ lookup } = {}) {
  const common = (ctx) => ({ maxConcurrent: env.MAX_CONCURRENT_BROWSERS, allowPrivate: allowPrivate(), signal: ctx.signal, lookup, onProgress: ctx.progress })
  return {
    run: {
      schema: sessionSchema,
      total: (p) => p.engines.length,
      execute: (p, ctx, adapter) => adapter.run({ url: p.url, engines: uniq(p.engines), viewport: p.viewport, fullPage: p.fullPage, observeMs: p.observeMs, screenshot: p.screenshot, ...common(ctx) }),
    },
    responsive: {
      schema: responsiveSchema,
      total: (p) => uniq(p.engines).length * p.viewports.length,
      validate: (p) => {
        if (new Set(p.viewports.map((v) => v.id)).size !== p.viewports.length) return 'Viewport ids must be unique'
        if (p.viewports.some((v) => v.profileId && !getProfile(v.profileId))) return 'Unknown device profile'
        return null
      },
      execute: (p, ctx, adapter) => adapter.responsive({ url: p.url, engines: uniq(p.engines), viewports: p.viewports, fullPage: p.fullPage, observeMs: p.observeMs, ...common(ctx) }),
    },
    audit: {
      schema: auditSchema,
      total: (p) => uniq(p.engines).length,
      execute: (p, ctx, adapter) => adapter.audit({ url: p.url, engines: uniq(p.engines), viewport: p.viewport, checks: uniq(p.checks), ...common(ctx) }),
    },
  }
}

module.exports = { createJobTypes }
