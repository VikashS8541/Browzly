const os = require('node:os')
const pLimitModule = require('p-limit')
const { getBrowser, closeBrowser, LABELS } = require('./engines')
const { assertSafeUrl, UrlBlockedError } = require('../security/urlGuard')
const logger = require('../config/logger')

const pLimit = pLimitModule.default || pLimitModule

const NAV_TIMEOUT_MS = 20000
const SESSION_DEADLINE_MS = 45000
const MAX_FULLPAGE_HEIGHT = 12000
const MAX_COLLECTED = 50
const MAX_QUEUED = 6
const VERDICT_TTL_MS = 5000
const MAX_BODY_BYTES = 25 * 1024 * 1024

class BusyError extends Error {
  constructor(message) {
    super(message)
    this.status = 503
    this.code = 'busy'
  }
}

let limit = null
let limitSize = 0
function getLimiter(size) {
  if (!limit || limitSize !== size) {
    limit = pLimit(size)
    limitSize = size
  }
  return limit
}

function describeFailure(err, aborted) {
  if (err instanceof UrlBlockedError) return { code: err.code, message: err.message }
  const msg = String(err.message || err)
  if (aborted) return { code: 'cancelled', message: 'Test cancelled' }
  if (/BLOCKED_BY_CLIENT|blockedbyclient/i.test(msg)) return { code: 'blocked', message: 'The page redirected somewhere that is not allowed' }
  if (/Timeout|timed out/i.test(msg)) return { code: 'timeout', message: 'The page did not finish loading in time' }
  if (/ERR_NAME_NOT_RESOLVED|NS_ERROR_UNKNOWN_HOST|could not be found|ENOTFOUND|EAI_AGAIN/i.test(msg)) return { code: 'dns_failed', message: 'The host name could not be resolved' }
  if (/ERR_CONNECTION_REFUSED|NS_ERROR_CONNECTION_REFUSED|Connection refused|ECONNREFUSED/i.test(msg)) return { code: 'connection_refused', message: 'The server refused the connection' }
  if (/ERR_CERT|SSL|certificate|SEC_ERROR|CERT_|self.signed|expired/i.test(msg)) return { code: 'tls_error', message: 'The site has an invalid or untrusted TLS certificate' }
  if (/ERR_TOO_MANY_REDIRECTS/i.test(msg)) return { code: 'too_many_redirects', message: 'Too many redirects' }
  if (/Target (page|closed)|browser has been closed|Browser closed/i.test(msg)) return { code: 'browser_closed', message: 'The browser session ended unexpectedly' }
  return { code: 'navigation_failed', message: 'The page could not be loaded' }
}

/** Close a context, but never wait forever: if the browser is wedged, restart that engine so the next session is clean. */
async function releaseContext(context, engine) {
  if (!context) return
  const closed = await Promise.race([
    context.close().then(() => true, () => true),
    new Promise((r) => setTimeout(() => r(false), 5000)),
  ])
  if (!closed) {
    logger.warn({ engine }, 'context did not close; restarting engine')
    await closeBrowser(engine)
  }
}

/**
 * Run one real navigation + screenshot in one engine and report what happened.
 * Every request the page makes (main document, redirect hops, subresources) is re-validated against the SSRF rules.
 */
async function runEngine({ url, engine, viewport, fullPage, allowPrivate, signal, lookup }) {
  const startedAt = new Date()
  const result = { engine, label: LABELS[engine], startedAt: startedAt.toISOString() }
  let context
  const blocked = []
  const failedRequests = []
  const consoleErrors = []
  let requests = 0
  let lastRouteError = null // network error from our own fetch, used to classify a failed navigation

  // Cancellation and the overall deadline reject immediately; we never wait on a stuck page to notice.
  let onAbort
  const aborted = new Promise((_, reject) => {
    onAbort = () => {
      reject(Object.assign(new Error('aborted'), { aborted: true }))
      context?.close().catch(() => {})
    }
    if (signal?.aborted) onAbort()
    signal?.addEventListener('abort', onAbort)
  })
  aborted.catch(() => {})
  const deadline = setTimeout(() => {
    onAbort()
  }, SESSION_DEADLINE_MS)

  const work = (async () => {
    const safeUrl = await assertSafeUrl(url, { allowPrivate, lookup })
    const browser = await getBrowser(engine)
    result.browserVersion = browser.version()
    context = await browser.newContext({
      viewport,
      acceptDownloads: false,
      serviceWorkers: 'block',
      permissions: [],
      ignoreHTTPSErrors: false,
      locale: 'en-US',
    })

    if (signal?.aborted) throw new Error('aborted') // cancelled while the browser was starting
    const verdicts = new Map() // host -> { at, verdict }, short-lived so DNS changes are noticed
    const check = async (target) => {
      const host = new URL(target).hostname
      const hit = verdicts.get(host)
      if (hit && Date.now() - hit.at < VERDICT_TTL_MS) return hit.verdict
      let verdict = 'ok'
      try {
        await assertSafeUrl(target, { allowPrivate, lookup })
      } catch (e) {
        verdict = e
      }
      verdicts.set(host, { at: Date.now(), verdict })
      return verdict
    }
    const block = (target, reason) => {
      if (blocked.length < MAX_COLLECTED) blocked.push({ url: target.slice(0, 300), reason })
    }

    // The browsers follow redirects inside their network stack, where we cannot see them, so every request is fetched
    // by us without following redirects. A redirect target is validated BEFORE the browser is allowed to follow it.
    await context.route('**/*', async (route) => {
      const reqUrl = route.request().url()
      if (!/^https?:/i.test(reqUrl)) return route.continue() // data:, blob:, about: carry no network destination
      const verdict = await check(reqUrl)
      if (verdict !== 'ok') {
        block(reqUrl, verdict.message)
        return route.abort('blockedbyclient').catch(() => {})
      }
      let response
      try {
        response = await route.fetch({ maxRedirects: 0, timeout: NAV_TIMEOUT_MS })
      } catch (e) {
        lastRouteError = e
        return route.abort('failed').catch(() => {})
      }
      const status = response.status()
      const location = response.headers().location
      if (status >= 300 && status < 400 && location) {
        let target
        try {
          target = new URL(location, reqUrl).href
        } catch {
          block(reqUrl, 'Redirect to an invalid URL')
          return route.abort('blockedbyclient').catch(() => {})
        }
        const next = /^https?:/i.test(target) ? await check(target) : new UrlBlockedError('scheme_blocked', 'Redirect to a non-http URL')
        if (next !== 'ok') {
          block(target, next.message)
          return route.abort('blockedbyclient').catch(() => {})
        }
      }
      const declared = Number(response.headers()['content-length'] || 0)
      if (declared > MAX_BODY_BYTES) {
        block(reqUrl, 'Response is larger than the 25 MB limit')
        return route.abort('failed').catch(() => {})
      }
      const body = await response.body().catch(() => null)
      if (!body || body.length > MAX_BODY_BYTES) {
        block(reqUrl, 'Response is larger than the 25 MB limit')
        return route.abort('failed').catch(() => {})
      }
      return route.fulfill({ response, body }).catch(() => {})
    })
    // WebSockets bypass request routing, so validate their destination too.
    await context.routeWebSocket(/.*/, async (ws) => {
      const target = ws.url().replace(/^ws/i, 'http')
      const verdict = await check(target)
      if (verdict !== 'ok') {
        block(ws.url(), verdict.message)
        return ws.close({ code: 1008, reason: 'blocked' })
      }
      ws.connectToServer()
    })

    const page = await context.newPage()
    page.on('request', () => { requests += 1 })
    page.on('requestfailed', (r) => {
      if (failedRequests.length < MAX_COLLECTED) failedRequests.push({ url: r.url().slice(0, 300), error: r.failure()?.errorText || 'failed' })
    })
    page.on('console', (m) => {
      if (m.type() === 'error' && consoleErrors.length < MAX_COLLECTED) consoleErrors.push(m.text().slice(0, 300))
    })
    page.on('pageerror', (e) => {
      if (consoleErrors.length < MAX_COLLECTED) consoleErrors.push(`Uncaught: ${String(e.message || e).slice(0, 300)}`)
    })
    page.on('dialog', (d) => d.dismiss().catch(() => {}))

    const response = await page.goto(safeUrl, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS })
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})

    const redirects = []
    for (let r = response?.request().redirectedFrom(); r; r = r.redirectedFrom()) {
      redirects.unshift({ url: r.url(), status: (await r.response())?.status() ?? null })
    }
    const timing = await page
      .evaluate(() => {
        const n = performance.getEntriesByType('navigation')[0]
        return n ? { domContentLoadedMs: Math.round(n.domContentLoadedEventEnd), loadMs: Math.round(n.loadEventEnd) } : null
      })
      .catch(() => null)
    const userAgent = await page.evaluate(() => navigator.userAgent).catch(() => null)

    const height = fullPage ? await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0) : 0
    const useFull = Boolean(fullPage) && height > 0 && height <= MAX_FULLPAGE_HEIGHT
    const note = fullPage && !useFull ? `Page is taller than ${MAX_FULLPAGE_HEIGHT}px, so only the visible viewport was captured` : undefined
    const shot = await page.screenshot({ type: 'png', fullPage: useFull })

    Object.assign(result, {
      ok: true,
      requestedUrl: safeUrl,
      finalUrl: page.url(),
      status: response?.status() ?? null,
      statusText: response?.statusText() || '',
      contentType: response?.headers()['content-type'] || null,
      title: (await page.title().catch(() => '')) || '',
      redirects,
      timing,
      userAgent,
      viewport,
      requestCount: requests,
      failedRequests,
      blockedRequests: blocked,
      consoleErrors,
      screenshot: { mime: 'image/png', base64: shot.toString('base64'), bytes: shot.length, fullPage: useFull, note },
    })
  })()
  work.catch(() => {})
  try {
    await Promise.race([work, aborted])
  } catch (err) {
    let f = describeFailure(lastRouteError && /ERR_FAILED/.test(String(err.message)) ? lastRouteError : err, signal?.aborted || err.aborted)
    // Firefox and WebKit report a blocked redirect as a generic failure; we know why.
    if (f.code === 'navigation_failed' && blocked.length) f = { code: 'blocked', message: 'The page redirected somewhere that is not allowed' }
    if (f.code === 'navigation_failed') logger.warn({ engine, err: String(err.message).slice(0, 300) }, 'session failed')
    Object.assign(result, { ok: false, error: f, blockedRequests: blocked, failedRequests, consoleErrors })
  } finally {
    clearTimeout(deadline)
    signal?.removeEventListener('abort', onAbort)
    await releaseContext(context, engine) // always release the browser context
    result.finishedAt = new Date().toISOString()
    result.durationMs = Date.parse(result.finishedAt) - startedAt.getTime()
  }
  return result
}

/** Runs the requested engines in parallel, bounded by a global concurrency limit and queue length. */
async function runSession({ url, engines, viewport, fullPage = false, maxConcurrent = 2, allowPrivate = false, signal, lookup }) {
  const run = getLimiter(maxConcurrent)
  if (run.pendingCount + run.activeCount + engines.length > maxConcurrent + MAX_QUEUED) {
    throw new BusyError('The test runner is busy. Try again in a moment.')
  }
  const results = await Promise.all(
    engines.map((engine) => run(() => runEngine({ url, engine, viewport, fullPage, allowPrivate, signal, lookup }))),
  )
  return { results, host: { platform: process.platform, release: os.release(), arch: process.arch } }
}

module.exports = { runSession, runEngine, BusyError }
