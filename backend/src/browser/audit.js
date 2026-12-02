/* global PerformanceObserver, performance, document, window */
const os = require('node:os')
const axeCore = require('axe-core')
const pLimitModule = require('p-limit')
const { LABELS } = require('./engines')
const { createGuardedContext, NAV_TIMEOUT_MS } = require('./guardedContext')
const { getLimiter, releaseContext, describeFailure, BusyError, MAX_QUEUED } = require('./runner')
const { assertSafeUrl } = require('../security/urlGuard')
const { summarizeNetwork } = require('../diagnostics/issues')
const { reduceAxe, deriveAccessibilityIssues, derivePerformanceIssues, rate } = require('../diagnostics/auditIssues')
const logger = require('../config/logger')

const pLimit = pLimitModule.default || pLimitModule
const ENGINE_DEADLINE_MS = 60000
const AXE_TIMEOUT_MS = 30000
const SETTLE_MS = 1500 // lets late layout shifts and the final LCP candidate arrive
const TOP_REQUESTS = 8

/** Runs in the page before any of its scripts: records the metrics that must be observed from the start. */
function installObservers() {
  const bz = { lcp: null, cls: 0, clsSession: { value: 0, first: 0, last: 0 }, longTasks: [], supported: [] }
  Object.defineProperty(window, '__browzlyPerf', { value: bz, enumerable: false })
  const types = (PerformanceObserver && PerformanceObserver.supportedEntryTypes) || []
  bz.supported = [...types]
  const watch = (type, fn) => {
    if (!types.includes(type)) return
    try { new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true }) } catch { /* unsupported in this engine */ }
  }
  watch('largest-contentful-paint', (e) => { bz.lcp = { time: e.startTime, size: e.size, tag: e.element ? e.element.tagName.toLowerCase() : null } })
  watch('layout-shift', (e) => {
    if (e.hadRecentInput) return
    const s = bz.clsSession
    // Core Web Vitals CLS: the worst "session window" (shifts less than 1s apart, window at most 5s)
    if (s.value && e.startTime - s.last < 1000 && e.startTime - s.first < 5000) s.value += e.value
    else { s.value = e.value; s.first = e.startTime }
    s.last = e.startTime
    bz.cls = Math.max(bz.cls, s.value)
  })
  watch('longtask', (e) => { bz.longTasks.push({ start: e.startTime, duration: e.duration }) })
}

function collectPerformance() {
  const bz = window.__browzlyPerf || { lcp: null, cls: 0, longTasks: [], supported: [] }
  const nav = performance.getEntriesByType('navigation')[0]
  const fcpEntry = performance.getEntriesByName('first-contentful-paint')[0]
  const fcp = fcpEntry ? fcpEntry.startTime : null
  const has = (t) => bz.supported.includes(t)
  const tbt = has('longtask') && fcp != null
    ? bz.longTasks.filter((t) => t.start >= fcp).reduce((a, t) => a + Math.max(0, t.duration - 50), 0)
    : null
  return {
    metrics: {
      ttfb: nav && nav.responseStart > 0 ? nav.responseStart : null, // 0 means the engine did not expose it
      fcp,
      lcp: has('largest-contentful-paint') && bz.lcp ? bz.lcp.time : null,
      cls: has('layout-shift') ? bz.cls : null,
      tbt,
    },
    unsupported: ['largest-contentful-paint', 'layout-shift', 'longtask'].filter((t) => !has(t)),
    lcpElement: bz.lcp ? { tag: bz.lcp.tag, size: bz.lcp.size } : null,
    timing: nav ? { domContentLoadedMs: Math.round(nav.domContentLoadedEventEnd), loadMs: Math.round(nav.loadEventEnd), transferSize: nav.transferSize || null } : null,
    longTasks: has('longtask') ? { count: bz.longTasks.length, longestMs: Math.round(Math.max(0, ...bz.longTasks.map((t) => t.duration))) } : null,
    dom: { nodes: document.getElementsByTagName('*').length },
    memory: performance.memory ? { usedJSHeapMB: Math.round(performance.memory.usedJSHeapSize / 1048576) } : null,
  }
}

const round = (n) => (n == null ? null : Math.round(n * 1000) / 1000)

async function auditEngine({ url, engine, viewport, checks, allowPrivate, lookup, signal }) {
  const result = { engine, label: LABELS[engine] }
  let context
  let routeState = { lastRouteError: null }
  let blocked = []
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), ENGINE_DEADLINE_MS)
  const aborted = new Promise((_, reject) => {
    const fire = () => reject(Object.assign(new Error('aborted'), { aborted: true }))
    if (signal?.aborted || deadline.signal.aborted) fire()
    signal?.addEventListener('abort', fire)
    deadline.signal.addEventListener('abort', fire)
  })
  aborted.catch(() => {})

  const stopped = () => signal?.aborted || deadline.signal.aborted
  const work = (async () => {
    if (stopped()) throw Object.assign(new Error('aborted'), { aborted: true })
    const safeUrl = await assertSafeUrl(url, { allowPrivate, lookup })
    const guarded = await createGuardedContext(engine, { viewport, allowPrivate, lookup })
    context = guarded.context
    if (stopped()) { // cancelled or timed out while the browser was starting: nobody else will close this context
      await releaseContext(context, engine)
      context = undefined
      throw Object.assign(new Error('aborted'), { aborted: true })
    }
    routeState = guarded.state
    blocked = guarded.blocked
    const page = await context.newPage()
    page.on('dialog', (d) => d.dismiss().catch(() => {}))
    if (checks.includes('performance')) await page.addInitScript(installObservers)
    const response = await page.goto(safeUrl, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS })
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
    await page.waitForTimeout(SETTLE_MS)
    const out = { ok: true, status: response?.status() ?? null, finalUrl: page.url(), title: (await page.title().catch(() => '')) || '', browserVersion: guarded.browser.version(), issues: [] }

    if (checks.includes('performance')) {
      const perf = await page.evaluate(collectPerformance)
      const totals = summarizeNetwork(guarded.network.entries)
      const m = Object.fromEntries(Object.entries(perf.metrics).map(([k, v]) => [k, round(v)]))
      const byType = {}
      for (const n of guarded.network.entries) {
        const b = (byType[n.type] ||= { count: 0, bytes: 0 })
        b.count += 1
        b.bytes += n.size || 0
      }
      const biggest = [...guarded.network.entries].filter((n) => n.size).sort((a, b) => b.size - a.size).slice(0, TOP_REQUESTS)
        .map((n) => ({ url: n.url, type: n.type, size: n.size, durationMs: n.durationMs, status: n.status }))
      const slowest = [...guarded.network.entries].filter((n) => n.durationMs).sort((a, b) => b.durationMs - a.durationMs).slice(0, TOP_REQUESTS)
        .map((n) => ({ url: n.url, type: n.type, size: n.size ?? null, durationMs: n.durationMs, status: n.status }))
      out.performance = {
        metrics: m,
        ratings: Object.fromEntries(Object.keys(m).map((k) => [k, rate(k, m[k])])),
        unsupported: perf.unsupported,
        lcpElement: perf.lcpElement,
        timing: perf.timing,
        longTasks: perf.longTasks,
        dom: perf.dom,
        memory: perf.memory,
        resources: { totals: { requests: totals.requests, bytes: totals.bytes, failed: totals.failed }, byType, biggest, slowest, dropped: guarded.network.dropped },
      }
      out.issues.push(...derivePerformanceIssues({ metrics: m, dom: perf.dom }, totals))
    }

    if (checks.includes('accessibility')) {
      await page.evaluate(axeCore.source) // evaluated through the browser protocol, so a page CSP cannot block it
      const raw = await page.evaluate((timeout) => Promise.race([
        window.axe.run(document, { resultTypes: ['violations', 'incomplete', 'passes', 'inapplicable'], iframes: true }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('axe timed out')), timeout)),
      ]), AXE_TIMEOUT_MS)
      out.accessibility = reduceAxe(raw)
      out.issues.push(...deriveAccessibilityIssues(out.accessibility))
    }
    return out
  })()
  work.catch(() => {})
  try {
    return { ...result, ...(await Promise.race([work, aborted])) }
  } catch (err) {
    const cancelled = Boolean(signal?.aborted)
    let f = deadline.signal.aborted && !cancelled
      ? { code: 'timeout', message: 'The audit did not finish in time' }
      : describeFailure(routeState.lastRouteError && /ERR_FAILED/.test(String(err.message)) ? routeState.lastRouteError : err, cancelled)
    if (/axe timed out/.test(String(err.message))) f = { code: 'axe_timeout', message: 'The accessibility scan took too long on this page' }
    if (f.code === 'navigation_failed' && blocked.length) f = { code: 'blocked', message: 'The page redirected somewhere that is not allowed' }
    if (f.code === 'navigation_failed') logger.warn({ engine, err: String(err.message).slice(0, 300) }, 'audit failed')
    return { ...result, ok: false, error: f, issues: [] }
  } finally {
    clearTimeout(timer)
    await releaseContext(context, engine)
  }
}

/** Run the selected checks in each selected engine. Bounded by the shared browser concurrency and queue. */
async function runAudit({ url, engines, viewport, checks, maxConcurrent = 2, allowPrivate = false, signal, lookup, onProgress }) {
  const shared = getLimiter(maxConcurrent)
  if (shared.pendingCount + shared.activeCount + engines.length > maxConcurrent + MAX_QUEUED) throw new BusyError('The test runner is busy. Try again in a moment.')
  const own = pLimit(2)
  const startedAt = Date.now()
  let done = 0
  const tick = (message) => onProgress?.({ done, total: engines.length, message })
  tick('Starting')
  const results = await Promise.all(engines.map((engine) => own(() => shared(async () => {
    if (signal?.aborted) return { engine, label: LABELS[engine], ok: false, error: { code: 'cancelled', message: 'Test cancelled' }, issues: [] }
    tick(`Auditing in ${LABELS[engine]}`)
    const r = await auditEngine({ url, engine, viewport, checks, allowPrivate, lookup, signal })
    done += 1
    tick(`${LABELS[engine]} finished`)
    return r
  }))))
  return { url, checks, viewport, results, durationMs: Date.now() - startedAt, host: { platform: process.platform, release: os.release(), arch: process.arch, axe: axeCore.version } }
}

module.exports = { runAudit, auditEngine }
