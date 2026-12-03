const os = require('node:os')
const pLimitModule = require('p-limit')
const { closeBrowser, LABELS } = require('./engines')
const crypto = require('node:crypto')
const { createGuardedContext, NAV_TIMEOUT_MS, MAX_COLLECTED } = require('./guardedContext')
const { loadLazyContent } = require('./lazyContent')
const { deriveIssues, summarizeNetwork } = require('../diagnostics/issues')
const { assertSafeUrl, UrlBlockedError } = require('../security/urlGuard')
const logger = require('../config/logger')

const pLimit = pLimitModule.default || pLimitModule

const SESSION_DEADLINE_MS = 45000
const MAX_FULLPAGE_HEIGHT = 12000
const MAX_QUEUED = 6
const MAX_CONSOLE = 300
const MAX_ERRORS = 100
const MAX_OBSERVE_MS = 10000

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

function buildDiagnostics({ consoleEntries, consoleCounts, errors, rejections, networkLog, pageUrl }) {
  const entries = networkLog.entries
  return {
    console: { entries: consoleEntries, counts: consoleCounts },
    errors,
    rejections,
    network: { entries, dropped: networkLog.dropped, totals: summarizeNetwork(entries) },
    issues: deriveIssues({ errors, rejections, consoleEntries, network: entries, pageUrl }),
  }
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
async function runEngine({ url, engine, viewport, fullPage, allowPrivate, signal, lookup, observeMs = 0, screenshot = true }) {
  const startedAt = new Date()
  const result = { engine, label: LABELS[engine], startedAt: startedAt.toISOString() }
  let context
  let blocked = []
  let routeState = { lastRouteError: null }
  const failedRequests = []
  const consoleErrors = []
  let requests = 0
  let networkLog = { entries: [], dropped: 0 }
  let pageUrl = ''
  const consoleEntries = []
  const consoleCounts = {}
  const errors = []
  const rejections = []
  const rejectionToken = `__browzly_rejection_${crypto.randomBytes(8).toString('hex')}__` // unguessable, so pages cannot fake findings
  let t0 = Date.now()

  // Cancellation and the overall deadline reject immediately; we never wait on a stuck page to notice.
  let onAbort
  let stopped = false
  const aborted = new Promise((_, reject) => {
    onAbort = () => {
      stopped = true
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
    if (stopped) throw Object.assign(new Error('aborted'), { aborted: true })
    const safeUrl = await assertSafeUrl(url, { allowPrivate, lookup })
    const guarded = await createGuardedContext(engine, { viewport, allowPrivate, lookup })
    context = guarded.context
    if (stopped) { // cancelled or timed out while the browser was starting: nobody else will close this context
      await releaseContext(context, engine)
      context = undefined
      throw Object.assign(new Error('aborted'), { aborted: true })
    }
    result.browserVersion = guarded.browser.version()
    blocked = guarded.blocked
    routeState = guarded.state
    networkLog = guarded.network
    t0 = guarded.network.t0
    if (signal?.aborted) throw new Error('aborted') // cancelled while the browser was starting
    const page = await context.newPage()
    page.on('request', () => { requests += 1 })
    page.on('requestfailed', (r) => {
      if (failedRequests.length < MAX_COLLECTED) failedRequests.push({ url: r.url().slice(0, 300), error: r.failure()?.errorText || 'failed' })
    })
    // Unhandled promise rejections are not reliably reported by every engine, so the page reports them to the console with a secret marker.
    await page.addInitScript((token) => {
      window.addEventListener('unhandledrejection', (ev) => {
        const r = ev.reason
        const message = r && r.message ? r.message : String(r)
        console.error(token + JSON.stringify({ message: String(message).slice(0, 500), stack: r && r.stack ? String(r.stack).slice(0, 1500) : null }))
      })
    }, rejectionToken)
    page.on('console', (m) => {
      const text = m.text()
      const tMs = Date.now() - t0
      if (text.startsWith(rejectionToken)) {
        try {
          const r = JSON.parse(text.slice(rejectionToken.length))
          if (rejections.length < MAX_ERRORS) rejections.push({ message: r.message, stack: r.stack, tMs })
        } catch { /* malformed marker: ignore */ }
        return
      }
      consoleCounts[m.type()] = (consoleCounts[m.type()] || 0) + 1
      if (m.type() === 'error' && consoleErrors.length < MAX_COLLECTED) consoleErrors.push(text.slice(0, 300))
      if (consoleEntries.length < MAX_CONSOLE) {
        const loc = m.location()
        consoleEntries.push({ type: m.type(), text: text.slice(0, 1000), tMs, location: loc?.url ? { url: loc.url.slice(0, 300), line: loc.lineNumber, column: loc.columnNumber } : null })
      }
    })
    page.on('pageerror', (e) => {
      const message = String(e?.message || e).slice(0, 500)
      if (consoleErrors.length < MAX_COLLECTED) consoleErrors.push(`Uncaught: ${message.slice(0, 300)}`)
      if (errors.length < MAX_ERRORS) errors.push({ message, stack: e?.stack ? String(e.stack).slice(0, 1500) : null, tMs: Date.now() - t0 })
    })
    page.on('crash', () => { if (errors.length < MAX_ERRORS) errors.push({ message: 'The page crashed', stack: null, tMs: Date.now() - t0 }) })
    page.on('dialog', (d) => d.dismiss().catch(() => {}))

    const response = await page.goto(safeUrl, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS })
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
    if (observeMs > 0) await page.waitForTimeout(Math.min(observeMs, MAX_OBSERVE_MS)) // let late errors and requests surface
    if (screenshot && fullPage) await loadLazyContent(page, { maxHeight: MAX_FULLPAGE_HEIGHT }) // lazy images and scroll reveals must be loaded before a full-page capture
    pageUrl = page.url()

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
    if (screenshot) await page.evaluate(() => (document.fonts ? document.fonts.ready : null)).catch(() => {}) // web fonts settled, so repeated captures are comparable
    const shot = screenshot ? await page.screenshot({ type: 'png', fullPage: useFull, animations: 'disabled', caret: 'hide' }) : null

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
      screenshot: shot ? { mime: 'image/png', base64: shot.toString('base64'), bytes: shot.length, fullPage: useFull, note } : null,
    })
  })()
  work.catch(() => {})
  try {
    await Promise.race([work, aborted])
  } catch (err) {
    let f = describeFailure(routeState.lastRouteError && /ERR_FAILED/.test(String(err.message)) ? routeState.lastRouteError : err, signal?.aborted || err.aborted)
    // Firefox and WebKit report a blocked redirect as a generic failure; we know why.
    if (f.code === 'navigation_failed' && blocked.length) f = { code: 'blocked', message: 'The page redirected somewhere that is not allowed' }
    if (f.code === 'navigation_failed') logger.warn({ engine, err: String(err.message).slice(0, 300) }, 'session failed')
    Object.assign(result, { ok: false, error: f, blockedRequests: blocked, failedRequests, consoleErrors })
  } finally {
    clearTimeout(deadline)
    signal?.removeEventListener('abort', onAbort)
    await releaseContext(context, engine) // always release the browser context
    result.diagnostics = buildDiagnostics({ consoleEntries, consoleCounts, errors, rejections, networkLog, pageUrl: pageUrl || url })
    result.finishedAt = new Date().toISOString()
    result.durationMs = Date.parse(result.finishedAt) - startedAt.getTime()
  }
  return result
}

/** Runs the requested engines in parallel, bounded by a global concurrency limit and queue length. */
async function runSession({ url, engines, viewport, fullPage = false, observeMs = 0, screenshot = true, maxConcurrent = 2, allowPrivate = false, signal, lookup, onProgress }) {
  const run = getLimiter(maxConcurrent)
  if (run.pendingCount + run.activeCount + engines.length > maxConcurrent + MAX_QUEUED) {
    throw new BusyError('The test runner is busy. Try again in a moment.')
  }
  let done = 0
  const tick = (message) => onProgress?.({ done, total: engines.length, message })
  tick('Starting')
  const results = await Promise.all(
    engines.map((engine) => run(async () => {
      if (signal?.aborted) return { engine, label: LABELS[engine], ok: false, error: { code: 'cancelled', message: 'Test cancelled' } }
      tick(`Loading the page in ${LABELS[engine]}`)
      const r = await runEngine({ url, engine, viewport, fullPage, observeMs, screenshot, allowPrivate, signal, lookup })
      done += 1
      tick(`${LABELS[engine]} finished`)
      return r
    })),
  )
  return { results, host: { platform: process.platform, release: os.release(), arch: process.arch } }
}

module.exports = { runSession, runEngine, BusyError, getLimiter, releaseContext, describeFailure, MAX_QUEUED }
