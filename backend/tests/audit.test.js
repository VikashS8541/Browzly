import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import http from 'node:http'
import request from 'supertest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { createApp } = require('../src/app')
const { runAudit } = require('../src/browser/audit')
const { closeAllBrowsers } = require('../src/browser/engines')
const { reduceAxe, deriveAccessibilityIssues, derivePerformanceIssues, rate } = require('../src/diagnostics/auditIssues')

const verify = async (t) => {
  if (t === 'a') return { id: 'a', email: 'a@x.test', name: 'A' }
  throw Object.assign(new Error('bad'), { status: 401 })
}
const pub = async () => [{ address: '93.184.216.34', family: 4 }]

describe('rate / derive (pure)', () => {
  it('rates against Core Web Vitals thresholds', () => {
    expect(rate('lcp', 2000)).toBe('good')
    expect(rate('lcp', 3000)).toBe('needs-improvement')
    expect(rate('lcp', 5000)).toBe('poor')
    expect(rate('cls', 0.05)).toBe('good')
    expect(rate('cls', 0.3)).toBe('poor')
    expect(rate('lcp', null)).toBeNull()
  })

  it('creates findings only for metrics that are not good, and skips unmeasured ones', () => {
    const issues = derivePerformanceIssues({ metrics: { ttfb: 100, fcp: 2000, lcp: 5000, cls: 0.01, tbt: null }, dom: { nodes: 2000 } }, { bytes: 4 * 1048576, requests: 90 })
    expect(issues.map((i) => i.severity)).toEqual(['error', 'warning', 'warning', 'warning'])
    expect(issues[0].title).toContain('Largest Contentful Paint is 5000 ms (poor')
    expect(issues.some((i) => /Page weight is 4.0 MB across 90 requests/.test(i.title))).toBe(true)
    expect(issues.some((i) => /Large DOM: 2000/.test(i.title))).toBe(true)
    expect(derivePerformanceIssues({ metrics: { ttfb: 100, fcp: 100, lcp: 100, cls: 0, tbt: 0 }, dom: { nodes: 10 } }, { bytes: 1000, requests: 3 })).toEqual([])
  })

  it('reduces axe output, keeps only Deque help links and maps impact to severity', () => {
    const raw = {
      testEngine: { version: '4.14.1' },
      violations: [
        { id: 'image-alt', impact: 'critical', help: 'Images must have alternative text', description: 'd', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt', tags: ['wcag2a', 'cat.text-alternatives', 'junk'], nodes: Array.from({ length: 12 }, (_, i) => ({ target: [`img:nth-child(${i})`], html: '<img src="x">', failureSummary: 'Fix any of the following' })) },
        { id: 'x', impact: 'minor', help: 'h', description: 'd', helpUrl: 'https://evil.example/', tags: [], nodes: [{ target: [['#f', 'a']], html: '<p>', failureSummary: '' }] },
      ],
      incomplete: [{ id: 'color-contrast', impact: 'serious', help: 'c', nodes: [{}, {}] }],
      passes: [1, 2, 3], inapplicable: [1],
    }
    const a = reduceAxe(raw)
    expect(a.totals).toEqual({ rules: 2, elements: 13, byImpact: { critical: 1, minor: 1 } })
    expect(a.violations[0].nodes).toHaveLength(10)
    expect(a.violations[0].tags).toEqual(['wcag2a', 'cat.text-alternatives'])
    expect(a.violations[1].helpUrl).toBeNull()
    expect(a.violations[1].nodes[0].target).toBe('#f a')
    expect(a.incomplete[0]).toMatchObject({ id: 'color-contrast', count: 2 })
    const issues = deriveAccessibilityIssues(a)
    expect(issues.map((i) => i.severity)).toEqual(['critical', 'info'])
    expect(issues[0]).toMatchObject({ category: 'accessibility', count: 12 })
    expect(issues[0].title).toBe('Images must have alternative text (image-alt): 12 elements')
  })
})

const BAD = `<!doctype html><title>Audit fixture</title>
<style>body{font:16px sans-serif;margin:0}.low{color:#ccc;background:#fff}#late{height:200px;background:#eee}</style>
<h1>Fixture</h1>
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
<button></button>
<p class="low">Low contrast text that is hard to read</p>
<div id="slot"></div><p>Content below the late block</p>
<script>
  window.addEventListener('load', () => setTimeout(() => { const t = Date.now(); while (Date.now() - t < 350) {} }, 200)) // a long task after first paint
  setTimeout(() => { document.getElementById('slot').innerHTML = '<div id="late">late</div>' }, 300)  // layout shift
</script>`
const GOOD = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Good page</title></head><body><main><h1>Hello</h1><p>All good.</p></main></body></html>'

let server
let base
beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(req.url.startsWith('/good') ? GOOD : BAD)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})
afterAll(async () => {
  server.closeAllConnections?.()
  server.close()
  await closeAllBrowsers()
})

const viewport = { width: 1024, height: 768 }

describe('real audits', () => {
  it.each(['chromium', 'firefox', 'webkit'])('%s: axe finds the real accessibility problems on a bad page', async (engine) => {
    const out = await runAudit({ url: base + '/', engines: [engine], viewport, checks: ['accessibility'], allowPrivate: true })
    const r = out.results[0]
    expect(r.ok).toBe(true)
    expect(r.performance).toBeUndefined()
    const ids = r.accessibility.violations.map((v) => v.id)
    expect(ids).toEqual(expect.arrayContaining(['image-alt', 'button-name', 'html-has-lang']))
    expect(r.accessibility.passes).toBeGreaterThan(3)
    expect(r.issues.every((i) => i.category === 'accessibility')).toBe(true)
    expect(r.issues.find((i) => /image-alt/.test(i.title)).severity).toBe('critical')
    expect(out.host.axe).toMatch(/^4\./)
  }, 120000)

  it('a clean page has no violations', async () => {
    const out = await runAudit({ url: base + '/good', engines: ['chromium'], viewport, checks: ['accessibility'], allowPrivate: true })
    expect(out.results[0].accessibility.violations).toEqual([])
    expect(out.results[0].issues).toEqual([])
  }, 60000)

  it('chromium: measures TTFB, FCP, LCP, CLS and a long-task based TBT from the real page', async () => {
    const out = await runAudit({ url: base + '/', engines: ['chromium'], viewport, checks: ['performance'], allowPrivate: true })
    const p = out.results[0].performance
    expect(out.results[0].accessibility).toBeUndefined()
    expect(p.metrics.ttfb).toBeGreaterThan(0)
    expect(p.metrics.fcp).toBeGreaterThan(0)
    expect(p.metrics.lcp).toBeGreaterThan(0)
    expect(p.metrics.cls).toBeGreaterThan(0) // the late block shifted the paragraph below it
    expect(p.metrics.tbt).toBeGreaterThan(100) // a 350 ms task is 300 ms of blocking
    expect(p.longTasks.longestMs).toBeGreaterThanOrEqual(300)
    expect(p.unsupported).toEqual([])
    expect(p.dom.nodes).toBeGreaterThan(5)
    expect(p.resources.totals.requests).toBeGreaterThanOrEqual(1)
    expect(p.ratings.tbt).toBe('needs-improvement') // about 300 ms is between 200 and 600
    expect(out.results[0].issues.some((i) => /Total Blocking Time/.test(i.title))).toBe(true)
  }, 90000)

  it.each(['firefox', 'webkit'])('%s: reports what it can measure and names what it cannot', async (engine) => {
    const out = await runAudit({ url: base + '/good', engines: [engine], viewport, checks: ['performance'], allowPrivate: true })
    const p = out.results[0].performance
    expect(p.metrics.ttfb === null || p.metrics.ttfb > 0).toBe(true) // never a fake 0
    for (const m of ['lcp', 'cls', 'tbt']) {
      if (p.metrics[m] == null) expect(p.unsupported.length).toBeGreaterThan(0) // never a made-up number
    }
    expect(p.metrics.fcp === null || p.metrics.fcp > 0).toBe(true)
  }, 90000)

  it('both checks together, and a refused connection is a clean failure', async () => {
    const both = await runAudit({ url: base + '/good', engines: ['chromium'], viewport, checks: ['accessibility', 'performance'], allowPrivate: true })
    expect(both.results[0].accessibility).toBeDefined()
    expect(both.results[0].performance).toBeDefined()
    const dead = http.createServer().listen(0, '127.0.0.1')
    await new Promise((r) => dead.once('listening', r))
    const port = dead.address().port
    dead.close()
    const out = await runAudit({ url: `http://127.0.0.1:${port}/`, engines: ['chromium'], viewport, checks: ['accessibility'], allowPrivate: true })
    expect(out.results[0]).toMatchObject({ ok: false, error: { code: 'connection_refused' } })
  }, 90000)

  it('refuses private targets by default', async () => {
    const out = await runAudit({ url: base + '/', engines: ['chromium'], viewport, checks: ['accessibility'], allowPrivate: false })
    expect(out.results[0].ok).toBe(false)
  }, 30000)
})

describe('/api/audit', () => {
  const body = { url: 'https://example.com', engines: ['chromium'], viewport: { width: 1280, height: 720 }, checks: ['accessibility'] }
  const auth = (r) => r.set('Authorization', 'Bearer a')
  it('requires auth, validates input and refuses private URLs before running anything', async () => {
    const run = vi.fn(async () => ({ results: [] }))
    const app = createApp({ verify, audit: { run, lookup: pub } })
    expect((await request(app).post('/api/audit/run').send(body)).status).toBe(401)
    expect((await auth(request(app).post('/api/audit/run').send({ ...body, checks: [] }))).status).toBe(400)
    expect((await auth(request(app).post('/api/audit/run').send({ ...body, checks: ['seo'] }))).status).toBe(400)
    expect((await auth(request(app).post('/api/audit/run').send({ ...body, viewport: { width: 50, height: 50 } }))).status).toBe(400)
    expect((await auth(request(app).post('/api/audit/run').send({ ...body, url: 'http://169.254.169.254/' }))).status).toBe(422)
    expect(run).not.toHaveBeenCalled()
    const ok = await auth(request(app).post('/api/audit/run').send(body))
    expect(ok.status).toBe(200)
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ checks: ['accessibility'], engines: ['chromium'], allowPrivate: false }))
  })
})
