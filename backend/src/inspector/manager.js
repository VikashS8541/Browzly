const crypto = require('node:crypto')
const { createGuardedContext, NAV_TIMEOUT_MS } = require('../browser/guardedContext')
const { closeBrowser, LABELS } = require('../browser/engines')
const { assertSafeUrl } = require('../security/urlGuard')
const { loadLazyContent } = require('../browser/lazyContent')
const { callInPage } = require('./pageScripts')
const logger = require('../config/logger')

const MAX_FULLPAGE_HEIGHT = 12000
const MAX_CSS_BYTES = 100 * 1024
const MAX_DOM_NODES = 2500
const MAX_DOM_DEPTH = 40

class InspectorError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/**
 * Long-lived inspector sessions: one isolated, SSRF-guarded browser context + page per session.
 * Each session belongs to one user, is serialised (one operation at a time), expires when idle, and has a hard lifetime.
 */
function createInspectorManager({ maxSessions = 2, idleMs = 5 * 60 * 1000, maxLifeMs = 20 * 60 * 1000, allowPrivate = false, lookup } = {}) {
  const sessions = new Map()

  const close = async (id) => {
    const s = sessions.get(id)
    if (!s) return
    sessions.delete(id)
    clearTimeout(s.idleTimer)
    clearTimeout(s.lifeTimer)
    const closed = await Promise.race([s.context.close().then(() => true, () => true), new Promise((r) => setTimeout(() => r(false), 5000))])
    if (!closed) await closeBrowser(s.engine) // wedged context: restart the engine rather than leak it
  }

  const touch = (s) => {
    s.lastUsed = Date.now()
    s.expiresAt = Math.min(s.lastUsed + idleMs, s.startedAt + maxLifeMs)
    clearTimeout(s.idleTimer)
    s.idleTimer = setTimeout(() => close(s.id), s.expiresAt - Date.now())
    s.idleTimer.unref?.()
  }

  const closeForUser = async (userId) => {
    await Promise.all([...sessions.values()].filter((s) => s.userId === userId).map((s) => close(s.id)))
  }

  /** Serialise operations on a session so two requests never drive the page at once. */
  const run = (s, fn) => {
    const next = s.queue.then(() => fn(), () => fn())
    s.queue = next.catch(() => {})
    return next
  }

  // Lazy images and scroll reveals must be loaded before a full-page capture (see browser/lazyContent.js).
  const settle = (s) => loadLazyContent(s.page, { maxHeight: MAX_FULLPAGE_HEIGHT })

  const snapshot = async (s) => {
    const size = await s.page.evaluate(callInPage('documentSize'))
    const truncated = size.height > MAX_FULLPAGE_HEIGHT
    const vp = s.page.viewportSize()
    const buf = await s.page.screenshot({
      type: 'png',
      fullPage: true,
      ...(truncated ? { clip: { x: 0, y: 0, width: Math.min(size.width, vp.width), height: MAX_FULLPAGE_HEIGHT } } : {}),
    })
    return {
      mime: 'image/png',
      base64: buf.toString('base64'),
      bytes: buf.length,
      viewport: vp,
      document: { width: size.width, height: size.height },
      captured: { width: vp.width, height: Math.min(size.height, MAX_FULLPAGE_HEIGHT) },
      truncated,
    }
  }

  const meta = (s) => ({
    id: s.id,
    engine: s.engine,
    label: LABELS[s.engine],
    browserVersion: s.version,
    requestedUrl: s.requestedUrl,
    url: s.page.url(),
    title: s.title,
    status: s.status,
    viewport: s.page.viewportSize(),
    expiresAt: new Date(s.expiresAt).toISOString(),
    blockedRequests: s.blocked,
    cssRules: s.cssRules,
  })

  const must = (id, userId) => {
    const s = sessions.get(id)
    // Same answer for "does not exist" and "belongs to someone else": ids are not an oracle.
    if (!s || s.userId !== userId) throw new InspectorError(404, 'not_found', 'Inspector session not found or expired')
    return s
  }

  const op = async (id, userId, fn) => {
    const s = must(id, userId)
    return run(s, async () => {
      if (!sessions.has(id)) throw new InspectorError(404, 'not_found', 'Inspector session not found or expired')
      touch(s)
      try {
        return await fn(s)
      } catch (err) {
        if (err instanceof InspectorError) throw err
        if (/closed|Target/i.test(String(err.message))) throw new InspectorError(410, 'session_closed', 'The inspector session ended')
        logger.warn({ err: String(err.message).slice(0, 200) }, 'inspector operation failed')
        throw new InspectorError(500, 'operation_failed', 'The operation failed')
      }
    })
  }

  return {
    get size() {
      return sessions.size
    },

    /** URL checks only (no browser): lets the API refuse bad URLs without spending the caller's open budget. */
    validate: (url) => assertSafeUrl(url, { allowPrivate, lookup }),

    async open({ userId, url, engine, viewport }) {
      const safeUrl = await assertSafeUrl(url, { allowPrivate, lookup }) // throws UrlBlockedError (status 400)
      await closeForUser(userId) // one inspector session per user: opening a new one replaces the old
      if (sessions.size >= maxSessions) throw Object.assign(new Error('The inspector is busy. Try again in a moment.'), { status: 503, code: 'busy' })

      const guarded = await createGuardedContext(engine, { viewport, allowPrivate, lookup })
      const { context, blocked } = guarded
      const routeState = guarded.state
      const id = crypto.randomBytes(16).toString('hex')
      const s = {
        id, userId, engine, context, blocked, routeState, version: guarded.browser.version(), requestedUrl: safeUrl,
        startedAt: Date.now(), queue: Promise.resolve(), cssRules: null, title: '', status: null,
      }
      sessions.set(id, s)
      touch(s)
      s.lifeTimer = setTimeout(() => close(id), maxLifeMs)
      s.lifeTimer.unref?.()
      try {
        s.page = await context.newPage()
        context.on('page', (p) => { if (p !== s.page) p.close().catch(() => {}) }) // pop-ups are not followed
        s.page.on('dialog', (d) => d.dismiss().catch(() => {}))
        const response = await s.page.goto(safeUrl, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS })
        await s.page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
        s.status = response?.status() ?? null
        s.title = await s.page.title().catch(() => '')
        await settle(s)
        const shot = await snapshot(s)
        touch(s) // the idle clock starts when the session is ready, not when loading began
        return { session: meta(s), snapshot: shot }
      } catch (err) {
        const detail = String(s.routeState.lastRouteError && /ERR_FAILED/.test(String(err.message)) ? s.routeState.lastRouteError.message : err.message)
        await close(id)
        if (s.blocked.length && !/BLOCKED/.test(detail)) throw new InspectorError(422, 'blocked', 'The page redirected somewhere that is not allowed')
        if (/BLOCKED_BY_CLIENT|blockedbyclient/i.test(detail)) throw new InspectorError(422, 'blocked', 'The page redirected somewhere that is not allowed')
        if (/Timeout/i.test(detail)) throw new InspectorError(504, 'timeout', 'The page did not finish loading in time')
        if (/ERR_NAME_NOT_RESOLVED|ENOTFOUND|NS_ERROR_UNKNOWN_HOST/i.test(detail)) throw new InspectorError(502, 'dns_failed', 'The host name could not be resolved')
        if (/ECONNREFUSED|ERR_CONNECTION_REFUSED/i.test(detail)) throw new InspectorError(502, 'connection_refused', 'The server refused the connection')
        if (/CERT|SSL|certificate/i.test(detail)) throw new InspectorError(502, 'tls_error', 'The site has an invalid or untrusted TLS certificate')
        logger.warn({ err: detail.slice(0, 200) }, 'inspector open failed')
        throw new InspectorError(502, 'navigation_failed', 'The page could not be loaded')
      }
    },

    info: (id, userId) => op(id, userId, async (s) => ({ session: meta(s) })),
    screenshot: (id, userId) => op(id, userId, async (s) => {
      await settle(s)
      return { session: meta(s), snapshot: await snapshot(s) }
    }),

    dom: (id, userId) =>
      op(id, userId, async (s) => ({ dom: await s.page.evaluate(callInPage('readDomTree', { maxNodes: MAX_DOM_NODES, maxDepth: MAX_DOM_DEPTH })) })),

    pick: (id, userId, point) =>
      op(id, userId, async (s) => {
        const element = await s.page.evaluate(callInPage('pickElement', point))
        return { element }
      }),

    element: (id, userId, path) =>
      op(id, userId, async (s) => {
        const element = await s.page.evaluate(callInPage('inspectElement', path))
        if (!element) throw new InspectorError(404, 'element_not_found', 'That element no longer exists in the page')
        return { element }
      }),

    css: (id, userId, css) =>
      op(id, userId, async (s) => {
        if (Buffer.byteLength(css, 'utf8') > MAX_CSS_BYTES) throw new InspectorError(413, 'css_too_large', 'CSS is larger than 100 KB')
        const { rules } = await s.page.evaluate(callInPage('injectCss', css))
        s.cssRules = css.trim() ? rules : null
        return { session: meta(s), snapshot: await snapshot(s), rules }
      }),

    viewport: (id, userId, viewport) =>
      op(id, userId, async (s) => {
        await s.page.setViewportSize(viewport)
        await s.page.waitForTimeout(250) // let responsive layout settle
        await settle(s)
        return { session: meta(s), snapshot: await snapshot(s) }
      }),

    close: async (id, userId) => {
      must(id, userId)
      await close(id)
    },
    closeAll: async () => {
      await Promise.all([...sessions.keys()].map(close))
    },
  }
}

module.exports = { createInspectorManager, InspectorError, MAX_CSS_BYTES }
