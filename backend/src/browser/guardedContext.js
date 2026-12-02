const { getBrowser } = require('./engines')
const { assertSafeUrl, UrlBlockedError } = require('../security/urlGuard')

const NAV_TIMEOUT_MS = 20000
const VERDICT_TTL_MS = 5000
const MAX_BODY_BYTES = 25 * 1024 * 1024
const MAX_COLLECTED = 50
const MAX_NETWORK_ENTRIES = 1000

const SENSITIVE_HEADERS = new Set(['cookie', 'set-cookie', 'authorization', 'proxy-authorization', 'x-api-key', 'x-auth-token', 'x-csrf-token', 'x-xsrf-token'])

/** Header map for display: sensitive values are never kept, long values are cut, and the count is bounded. */
function redactHeaders(headers) {
  const out = {}
  for (const [name, value] of Object.entries(headers || {}).slice(0, 60)) {
    out[name] = SENSITIVE_HEADERS.has(name.toLowerCase()) ? '[redacted]' : String(value).slice(0, 400)
  }
  return out
}

/** Short, user-safe description of a network-level error raised by our own fetch. */
function describeNetworkError(e) {
  const msg = String(e?.message || e)
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(msg)) return 'DNS lookup failed'
  if (/ECONNREFUSED/i.test(msg)) return 'Connection refused'
  if (/ECONNRESET|socket hang up|EPIPE/i.test(msg)) return 'Connection reset'
  if (/CERT|SSL|self.signed|expired|TLS/i.test(msg)) return 'TLS certificate error'
  if (/timeout|timed out|ETIMEDOUT/i.test(msg)) return 'Timed out'
  return msg.split('\n')[0].slice(0, 160)
}

/**
 * A browser context whose every network request is validated by the SSRF guard.
 *
 * The browsers follow redirects inside their network stack, where we cannot see them, so each request is fetched by us
 * without following redirects. A redirect target is validated BEFORE the browser is allowed to follow it. WebSocket
 * destinations are validated too. Because every http(s) request passes through here, this is also where the complete
 * network log is recorded (method, status, size, timing, redacted headers, failures, blocked requests).
 * Used by both one-shot test runs and long-lived inspector sessions.
 */
async function createGuardedContext(engine, { viewport, allowPrivate = false, lookup, contextOptions = {} } = {}) {
  const browser = await getBrowser(engine)
  const context = await browser.newContext({
    viewport,
    acceptDownloads: false,
    serviceWorkers: 'block',
    permissions: [],
    ignoreHTTPSErrors: false,
    locale: 'en-US',
    ...contextOptions,
  })
  const blocked = []
  const state = { lastRouteError: null }
  const network = { entries: [], dropped: 0, t0: Date.now() }
  let seq = 0

  const record = (request, fields) => {
    if (network.entries.length >= MAX_NETWORK_ENTRIES) {
      network.dropped += 1
      return
    }
    network.entries.push({
      id: (seq += 1),
      method: request.method(),
      url: request.url().slice(0, 600),
      type: request.resourceType(),
      isNavigation: request.isNavigationRequest(),
      ...fields,
    })
  }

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

  await context.route('**/*', async (route) => {
    const request = route.request()
    const reqUrl = request.url()
    if (!/^https?:/i.test(reqUrl)) return route.continue() // data:, blob:, about: carry no network destination
    const startMs = Date.now() - network.t0
    const began = Date.now()
    const elapsed = () => Date.now() - began

    const verdict = await check(reqUrl)
    if (verdict !== 'ok') {
      block(reqUrl, verdict.message)
      record(request, { startMs, durationMs: 0, status: null, blocked: verdict.message })
      return route.abort('blockedbyclient').catch(() => {})
    }
    let response
    try {
      response = await route.fetch({ maxRedirects: 0, timeout: NAV_TIMEOUT_MS })
    } catch (e) {
      state.lastRouteError = e
      record(request, { startMs, durationMs: elapsed(), status: null, error: describeNetworkError(e) })
      return route.abort('failed').catch(() => {})
    }
    const status = response.status()
    const headers = response.headers()
    const location = headers.location
    let redirectTo
    if (status >= 300 && status < 400 && location) {
      let target
      try {
        target = new URL(location, reqUrl).href
      } catch {
        block(reqUrl, 'Redirect to an invalid URL')
        record(request, { startMs, durationMs: elapsed(), status, blocked: 'Redirect to an invalid URL' })
        return route.abort('blockedbyclient').catch(() => {})
      }
      const next = /^https?:/i.test(target) ? await check(target) : new UrlBlockedError('scheme_blocked', 'Redirect to a non-http URL')
      if (next !== 'ok') {
        block(target, next.message)
        record(request, { startMs, durationMs: elapsed(), status, redirectTo: target.slice(0, 600), blocked: next.message })
        return route.abort('blockedbyclient').catch(() => {})
      }
      redirectTo = target.slice(0, 600)
    }
    const common = {
      startMs,
      status,
      statusText: response.statusText(),
      mimeType: String(headers['content-type'] || '').split(';')[0].trim() || null,
      requestHeaders: redactHeaders(request.headers()),
      responseHeaders: redactHeaders(headers),
      ...(redirectTo ? { redirectTo } : {}),
    }
    const declared = Number(headers['content-length'] || 0)
    if (declared > MAX_BODY_BYTES) {
      block(reqUrl, 'Response is larger than the 25 MB limit')
      record(request, { ...common, durationMs: elapsed(), size: declared, blocked: 'Response is larger than the 25 MB limit' })
      return route.abort('failed').catch(() => {})
    }
    const body = await response.body().catch(() => null)
    if (!body || body.length > MAX_BODY_BYTES) {
      block(reqUrl, 'Response is larger than the 25 MB limit')
      record(request, { ...common, durationMs: elapsed(), size: body?.length ?? null, blocked: 'Response is larger than the 25 MB limit' })
      return route.abort('failed').catch(() => {})
    }
    record(request, { ...common, durationMs: elapsed(), size: body.length })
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

  return { context, browser, blocked, state, network }
}

module.exports = { createGuardedContext, redactHeaders, NAV_TIMEOUT_MS, MAX_COLLECTED, MAX_NETWORK_ENTRIES }
