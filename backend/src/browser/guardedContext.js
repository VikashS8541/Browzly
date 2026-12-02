const { getBrowser } = require('./engines')
const { assertSafeUrl, UrlBlockedError } = require('../security/urlGuard')

const NAV_TIMEOUT_MS = 20000
const VERDICT_TTL_MS = 5000
const MAX_BODY_BYTES = 25 * 1024 * 1024
const MAX_COLLECTED = 50

/**
 * A browser context whose every network request is validated by the SSRF guard.
 *
 * The browsers follow redirects inside their network stack, where we cannot see them, so each request is fetched by us
 * without following redirects. A redirect target is validated BEFORE the browser is allowed to follow it. WebSocket
 * destinations are validated too. Used by both one-shot test runs and long-lived inspector sessions.
 */
async function createGuardedContext(engine, { viewport, allowPrivate = false, lookup } = {}) {
  const browser = await getBrowser(engine)
  const context = await browser.newContext({
    viewport,
    acceptDownloads: false,
    serviceWorkers: 'block',
    permissions: [],
    ignoreHTTPSErrors: false,
    locale: 'en-US',
  })
  const blocked = []
  const state = { lastRouteError: null }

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
      state.lastRouteError = e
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

  return { context, browser, blocked, state }
}

module.exports = { createGuardedContext, NAV_TIMEOUT_MS, MAX_COLLECTED }
