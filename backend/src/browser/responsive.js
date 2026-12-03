const os = require('node:os')
const pLimitModule = require('p-limit')
const { LABELS } = require('./engines')
const { createGuardedContext, NAV_TIMEOUT_MS } = require('./guardedContext')
const { loadLazyContent } = require('./lazyContent')
const { getLimiter, releaseContext, describeFailure, BusyError, MAX_QUEUED } = require('./runner')
const { layoutProbe, deriveLayoutIssues } = require('./layoutChecks')
const { getProfile } = require('./devices')
const { assertSafeUrl } = require('../security/urlGuard')
const logger = require('../config/logger')

const pLimit = pLimitModule.default || pLimitModule

const BATCH_DEADLINE_MS = 150000
const SHOT_DEADLINE_MS = 40000
const MAX_FULLPAGE_HEIGHT = 8000
const MAX_VIEWPORTS = 8
const PER_REQUEST_PARALLEL = 2

/**
 * One real page load at one viewport/profile in one engine: screenshot (JPEG, CSS pixels) plus measured layout facts.
 * The layout checks are measurements taken by the browser, not guesses.
 */
async function captureViewport({ url, engine, vp, fullPage, observeMs, allowPrivate, lookup, signal }) {
  const profile = vp.profileId ? getProfile(vp.profileId) : null
  const label = vp.label || `${vp.width} x ${vp.height}`
  const base = { id: vp.id, label, width: vp.width, height: vp.height, profileId: profile?.id ?? null }
  const notes = []
  const contextOptions = {}
  if (profile) {
    contextOptions.deviceScaleFactor = profile.deviceScaleFactor
    contextOptions.hasTouch = profile.hasTouch
    contextOptions.userAgent = profile.userAgent
    if (engine === 'firefox') notes.push('Firefox has no mobile emulation mode: viewport, pixel ratio, touch and user agent were applied.')
    else contextOptions.isMobile = profile.isMobile
  }
  let context
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), SHOT_DEADLINE_MS)
  const aborted = new Promise((_, reject) => {
    const fire = () => reject(Object.assign(new Error('aborted'), { aborted: true }))
    if (signal?.aborted || deadline.signal.aborted) fire()
    signal?.addEventListener('abort', fire)
    deadline.signal.addEventListener('abort', fire)
  })
  aborted.catch(() => {})
  let routeState = { lastRouteError: null }
  let blocked = []
  const stopped = () => signal?.aborted || deadline.signal.aborted
  const work = (async () => {
    if (stopped()) throw Object.assign(new Error('aborted'), { aborted: true })
    const safeUrl = await assertSafeUrl(url, { allowPrivate, lookup })
    const guarded = await createGuardedContext(engine, { viewport: { width: vp.width, height: vp.height }, allowPrivate, lookup, contextOptions })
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
    const response = await page.goto(safeUrl, { waitUntil: 'load', timeout: NAV_TIMEOUT_MS })
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})
    if (observeMs > 0) await page.waitForTimeout(Math.min(observeMs, 5000))
    if (fullPage) await loadLazyContent(page, { maxHeight: MAX_FULLPAGE_HEIGHT }) // lazy images and scroll reveals must be loaded before a full-page capture
    const probe = await page.evaluate(layoutProbe)
    const useFull = Boolean(fullPage) && probe.scrollHeight > vp.height && probe.scrollHeight <= MAX_FULLPAGE_HEIGHT
    if (fullPage && probe.scrollHeight > MAX_FULLPAGE_HEIGHT) notes.push(`Page is taller than ${MAX_FULLPAGE_HEIGHT}px, so only the visible viewport was captured.`)
    const shot = await page.screenshot({ type: 'jpeg', quality: 72, fullPage: useFull, scale: 'css', animations: 'disabled', caret: 'hide' })
    return {
      ok: true,
      status: response?.status() ?? null,
      finalUrl: page.url(),
      title: (await page.title().catch(() => '')) || '',
      screenshot: { mime: 'image/jpeg', base64: shot.toString('base64'), bytes: shot.length, width: vp.width, height: useFull ? probe.scrollHeight : vp.height, fullPage: useFull },
      layout: { scrollWidth: probe.scrollWidth, viewportWidth: probe.viewportWidth, scrollHeight: probe.scrollHeight, viewportMeta: probe.viewportMeta, overflow: probe.overflow, smallTargets: probe.smallTargets, smallText: probe.smallText },
      issues: deriveLayoutIssues(probe, `${vp.width} x ${vp.height}`),
    }
  })()
  work.catch(() => {})
  try {
    const out = await Promise.race([work, aborted])
    return { ...base, ...out, notes }
  } catch (err) {
    const cancelled = Boolean(signal?.aborted)
    let f = deadline.signal.aborted && !cancelled
      ? { code: 'timeout', message: 'This viewport did not finish in time' }
      : describeFailure(routeState.lastRouteError && /ERR_FAILED/.test(String(err.message)) ? routeState.lastRouteError : err, cancelled)
    if (f.code === 'navigation_failed' && blocked.length) f.code = 'blocked'
    if (f.code === 'navigation_failed') logger.warn({ engine, err: String(err.message).slice(0, 300) }, 'responsive capture failed')
    return { ...base, ok: false, error: f, notes, issues: [] }
  } finally {
    clearTimeout(timer)
    await releaseContext(context, engine)
  }
}

/** Capture every requested viewport for every requested engine. Bounded by a per-request and a global concurrency limit. */
async function runResponsive({ url, engines, viewports, fullPage = true, observeMs = 0, maxConcurrent = 2, allowPrivate = false, signal, lookup, onProgress }) {
  if (viewports.length > MAX_VIEWPORTS) throw Object.assign(new Error(`At most ${MAX_VIEWPORTS} viewports per run`), { status: 400 })
  const shared = getLimiter(maxConcurrent)
  if (shared.pendingCount + shared.activeCount >= maxConcurrent + MAX_QUEUED) throw new BusyError('The test runner is busy. Try again in a moment.')
  const own = pLimit(PER_REQUEST_PARALLEL)

  const batch = new AbortController()
  const timer = setTimeout(() => batch.abort(), BATCH_DEADLINE_MS)
  const onAbort = () => batch.abort()
  signal?.addEventListener('abort', onAbort)
  const startedAt = Date.now()
  let finished = 0
  const total = engines.length * viewports.length
  const tick = (message) => onProgress?.({ done: finished, total, message })
  tick('Starting')
  try {
    const jobs = []
    for (const engine of engines) {
      for (const vp of viewports) {
        jobs.push({ engine, vp, promise: own(() => shared(async () => {
          if (batch.signal.aborted) return { id: vp.id, label: vp.label, width: vp.width, height: vp.height, ok: false, error: signal?.aborted ? { code: 'cancelled', message: 'Test cancelled' } : { code: 'timeout', message: 'Skipped: the run reached its time limit' }, notes: [], issues: [] }
          tick(`${LABELS[engine]} at ${vp.label || vp.width + ' x ' + vp.height}`)
          const r = await captureViewport({ url, engine, vp, fullPage, observeMs, allowPrivate, lookup, signal: batch.signal })
          finished += 1
          tick(`${LABELS[engine]} at ${vp.label || vp.width + ' x ' + vp.height} done`)
          return r
        })) })
      }
    }
    const done = await Promise.all(jobs.map((j) => j.promise))
    const results = engines.map((engine) => ({
      engine,
      label: LABELS[engine],
      viewports: jobs.flatMap((j, i) => (j.engine === engine ? [done[i]] : [])),
    }))
    return { url, results, durationMs: Date.now() - startedAt, host: { platform: process.platform, release: os.release(), arch: process.arch } }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}

module.exports = { runResponsive, captureViewport, MAX_VIEWPORTS }
