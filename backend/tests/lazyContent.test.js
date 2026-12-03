import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import http from 'node:http'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { PNG } = require('pngjs')
const { runSession } = require('../src/browser/runner')
const { runResponsive } = require('../src/browser/responsive')
const { closeAllBrowsers } = require('../src/browser/engines')
const { createInspectorManager } = require('../src/inspector/manager')

// Regression: lazy-loaded images and scroll-reveal sections used to be captured as blank boxes, because the page was
// never scrolled before a full-page screenshot.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
// Images sit about 3800 px and 5100 px down: further than the browser's own eager-loading distance, so only scrolling loads them.
const PAGE = `<!doctype html><title>Lazy fixture</title>
<style>html{scroll-behavior:smooth}body{margin:0}.sp{height:3800px}.sp2{height:1200px}.sp3{height:1000px}img{display:block;width:200px;height:100px}
.rev{height:300px;background:#cc0000;opacity:0}.rev.in{opacity:1}</style>
<div class=sp></div><img loading=lazy src=/lazy-1.png width=200 height=100>
<div class=sp2></div><img loading=lazy src=/lazy-2.png width=200 height=100>
<div class=sp3></div><div class=rev id=rev></div><div style="height:200px"></div>
<script>new IntersectionObserver((es)=>es.forEach((e)=>e.isIntersecting&&e.target.classList.add('in'))).observe(document.getElementById('rev'))</script>`
const INFINITE = `<!doctype html><title>Endless</title><style>body{margin:0}.b{height:1500px;background:linear-gradient(#fff,#ddd)}</style>
<div class=b></div><div class=b></div>
<script>addEventListener('scroll',()=>{if(innerHeight+scrollY>=document.documentElement.scrollHeight-600){const d=document.createElement('div');d.className='b';document.body.appendChild(d)}})</script>`

let server
let base
let lazyRequests = []
beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/') { res.setHeader('content-type', 'text/html'); return res.end(PAGE) }
    if (req.url === '/infinite') { res.setHeader('content-type', 'text/html'); return res.end(INFINITE) }
    if (req.url === '/slow') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><title>Slow</title><div style="height:2000px"></div><img loading=lazy src=/slow.png width=10 height=10>') }
    if (req.url.startsWith('/lazy-')) { lazyRequests.push(req.url); res.setHeader('content-type', 'image/png'); return res.end(PIXEL) }
    if (req.url === '/slow.png') return // never answers
    res.statusCode = 404
    res.end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})
afterAll(async () => {
  server.closeAllConnections?.()
  server.close()
  await closeAllBrowsers()
})
beforeEach(() => { lazyRequests = [] })

const viewport = { width: 800, height: 600 }
const pixelAt = (base64, x, y) => {
  const png = PNG.sync.read(Buffer.from(base64, 'base64'))
  const i = (png.width * y + x) * 4
  return { r: png.data[i], g: png.data[i + 1], b: png.data[i + 2], height: png.height }
}

describe('full-page captures load lazy content first', () => {
  it.each(['chromium', 'firefox', 'webkit'])('%s: lazy images are requested and scroll-reveal sections are visible in the screenshot', async (engine) => {
    const { results } = await runSession({ url: base + '/', engines: [engine], viewport, fullPage: true, allowPrivate: true })
    const r = results[0]
    expect(r.ok).toBe(true)
    expect(r.screenshot.fullPage).toBe(true)
    expect([...new Set(lazyRequests)].sort()).toEqual(['/lazy-1.png', '/lazy-2.png'])
    // the reveal block sits far below the first screen (about 6200 px down); without scrolling it stays at opacity 0 (white)
    const p = pixelAt(r.screenshot.base64, 100, 6350)
    expect(p.height).toBeGreaterThan(6500)
    expect(p.r).toBeGreaterThan(180)
    expect(p.g).toBeLessThan(60)
    expect(p.b).toBeLessThan(60)
  }, 90000)

  it('without full-page capture the page is left alone (no scrolling, no extra requests)', async () => {
    const { results } = await runSession({ url: base + '/', engines: ['chromium'], viewport, fullPage: false, allowPrivate: true })
    expect(results[0].ok).toBe(true)
    expect(lazyRequests).toEqual([])
  }, 60000)

  it('no screenshot requested: nothing is scrolled', async () => {
    const { results } = await runSession({ url: base + '/', engines: ['chromium'], viewport, fullPage: true, screenshot: false, allowPrivate: true })
    expect(results[0].ok).toBe(true)
    expect(lazyRequests).toEqual([])
  }, 60000)

  it('smooth scrolling on the page does not stop the page being scrolled through', async () => {
    // the fixture sets html{scroll-behavior:smooth}; the helper jumps instantly, so every lazy image is still reached
    const { results } = await runSession({ url: base + '/', engines: ['chromium'], viewport, fullPage: true, allowPrivate: true })
    expect(results[0].ok).toBe(true)
    expect(new Set(lazyRequests).size).toBe(2)
  }, 60000)

  it('an endless-scroll page cannot stall the test: it stops within the time budget', async () => {
    const t0 = Date.now()
    const { results } = await runSession({ url: base + '/infinite', engines: ['chromium'], viewport, fullPage: true, allowPrivate: true })
    expect(results[0].ok).toBe(true)
    expect(results[0].screenshot).toBeTruthy()
    expect(Date.now() - t0).toBeLessThan(30000)
  }, 60000)

  it('an image that never finishes loading cannot stall the test either', async () => {
    const t0 = Date.now()
    const { results } = await runSession({ url: base + '/slow', engines: ['chromium'], viewport, fullPage: true, allowPrivate: true })
    expect(results[0].ok).toBe(true)
    expect(results[0].screenshot).toBeTruthy()
    expect(Date.now() - t0).toBeLessThan(25000)
  }, 60000)

  it('responsive captures also load lazy content before a full-page screenshot', async () => {
    const out = await runResponsive({
      url: base + '/', engines: ['chromium'], fullPage: true, allowPrivate: true,
      viewports: [{ id: 'phone', label: 'Phone', width: 390, height: 844 }],
    })
    expect(out.results[0].viewports[0].ok).toBe(true)
    expect([...new Set(lazyRequests)].sort()).toEqual(['/lazy-1.png', '/lazy-2.png'])
  }, 90000)

  it('responsive without full-page does not scroll', async () => {
    const out = await runResponsive({
      url: base + '/', engines: ['chromium'], fullPage: false, allowPrivate: true,
      viewports: [{ id: 'phone', label: 'Phone', width: 390, height: 600 }],
    })
    expect(out.results[0].viewports[0].ok).toBe(true)
    expect(lazyRequests).toEqual([])
  }, 60000)
})

describe('the live inspector loads lazy content too', () => {
  it.each(['chromium', 'webkit'])('%s: the opened preview shows lazy images and revealed sections, and a refresh keeps them', async (engine) => {
    const manager = createInspectorManager({ maxSessions: 1, allowPrivate: true })
    try {
      const { session, snapshot } = await manager.open({ userId: 'u1', url: base + '/', engine, viewport })
      expect([...new Set(lazyRequests)].sort()).toEqual(['/lazy-1.png', '/lazy-2.png'])
      const p = pixelAt(snapshot.base64, 100, 6350)
      expect(p.r).toBeGreaterThan(180)
      expect(p.g).toBeLessThan(60)
      const again = await manager.screenshot(session.id, 'u1')
      const q = pixelAt(again.snapshot.base64, 100, 6350)
      expect(q.r).toBeGreaterThan(180)
      expect(q.g).toBeLessThan(60)
    } finally {
      await manager.closeAll()
    }
  }, 90000)

  it('a viewport change re-checks lazy content and an endless page cannot stall it', async () => {
    const manager = createInspectorManager({ maxSessions: 1, allowPrivate: true })
    try {
      const { session } = await manager.open({ userId: 'u1', url: base + '/infinite', engine: 'chromium', viewport })
      const t0 = Date.now()
      const out = await manager.viewport(session.id, 'u1', { width: 500, height: 700 })
      expect(out.snapshot.base64.length).toBeGreaterThan(100)
      expect(Date.now() - t0).toBeLessThan(30000)
    } finally {
      await manager.closeAll()
    }
  }, 90000)
})
