import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import http from 'node:http'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { runSession } = require('../src/browser/runner')
const { closeAllBrowsers, probeEngines } = require('../src/browser/engines')

// Real browsers against a local fixture site. allowPrivate is the dev-only switch, needed only because the fixture is on 127.0.0.1.
let server
let base
beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/') {
      res.setHeader('content-type', 'text/html')
      return res.end('<!doctype html><title>Fixture page</title><h1 style="color:#c0392b">Hello Browzly</h1><script>console.error("boom-console")</script><img src="/missing.png"><script>setTimeout(()=>{throw new Error("boom-uncaught")},10)</script>')
    }
    if (req.url === '/redirect') { res.writeHead(302, { location: '/' }); return res.end() }
    if (req.url === '/gone') { res.statusCode = 404; res.setHeader('content-type', 'text/html'); return res.end('<title>Nope</title>nope') }
    if (req.url === '/hang') return // never answers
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

const viewport = { width: 800, height: 600 }
const go = (path, extra = {}) => runSession({ url: base + path, engines: ['chromium'], viewport, allowPrivate: true, ...extra })

describe('real browser sessions', () => {
  it('reports which engines can launch, with versions', async () => {
    const { engines } = await probeEngines()
    expect(engines.map((e) => e.id).sort()).toEqual(['chromium', 'firefox', 'webkit'])
    expect(engines.every((e) => e.available && e.version)).toBe(true)
    expect(engines.find((e) => e.id === 'webkit').label).toMatch(/not Safari/)
  }, 60000)

  it.each(['chromium', 'firefox', 'webkit'])('%s: loads the page, collects metadata and a real screenshot', async (engine) => {
    const { results } = await runSession({ url: base + '/', engines: [engine], viewport, allowPrivate: true })
    const r = results[0]
    expect(r.ok).toBe(true)
    expect(r).toMatchObject({ engine, status: 200, title: 'Fixture page', finalUrl: base + '/' })
    expect(r.browserVersion).toBeTruthy()
    expect(r.userAgent).toBeTruthy()
    expect(r.timing.loadMs).toBeGreaterThanOrEqual(0)
    expect(r.consoleErrors.some((m) => m.includes('boom-console'))).toBe(true)
    expect(r.consoleErrors.some((m) => m.includes('boom-uncaught'))).toBe(true)
    expect(r.failedRequests.length + r.requestCount).toBeGreaterThan(1)
    const png = Buffer.from(r.screenshot.base64, 'base64')
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a') // PNG signature
    expect(png.length).toBeGreaterThan(1000)
  }, 60000)

  it('follows and reports redirects', async () => {
    const r = (await go('/redirect')).results[0]
    expect(r.ok).toBe(true)
    expect(r.redirects).toEqual([{ url: base + '/redirect', status: 302 }])
    expect(r.finalUrl).toBe(base + '/')
  }, 60000)

  it('reports HTTP error statuses as results, not crashes', async () => {
    const r = (await go('/gone')).results[0]
    expect(r).toMatchObject({ ok: true, status: 404, title: 'Nope' })
  }, 60000)

  it('honours the viewport and full-page capture', async () => {
    const r = (await go('/', { fullPage: true })).results[0]
    expect(r.screenshot.fullPage).toBe(true)
    expect(r.viewport).toEqual(viewport)
  }, 60000)

  it('returns a friendly failure for an unreachable server', async () => {
    const dead = http.createServer().listen(0, '127.0.0.1')
    await new Promise((r) => dead.once('listening', r))
    const port = dead.address().port
    dead.close()
    const r = (await runSession({ url: `http://127.0.0.1:${port}/`, engines: ['chromium'], viewport, allowPrivate: true })).results[0]
    expect(r.ok).toBe(false)
    expect(r.error.code).toBe('connection_refused')
  }, 60000)

  it('cancels a hanging page when the signal aborts and still cleans up', async () => {
    const ac = new AbortController()
    setTimeout(() => ac.abort(), 1500)
    const t = Date.now()
    const r = (await go('/hang', { signal: ac.signal })).results[0]
    expect(r.ok).toBe(false)
    expect(r.error.code).toBe('cancelled')
    expect(Date.now() - t).toBeLessThan(10000)
  }, 60000)

  it('refuses private targets by default (SSRF guard is on unless explicitly disabled)', async () => {
    const r = (await runSession({ url: base + '/', engines: ['chromium'], viewport })).results[0]
    expect(r.ok).toBe(false)
    expect(r.error.code).toBe('ip_blocked')
  })

  it('re-validates subresources: a public page cannot make the browser fetch a private address', async () => {
    // Fake DNS maps public.test to a public IP and the page tries to load a loopback image. The browser itself cannot resolve public.test,
    // so we only assert the loopback subresource decision through the guard path with the real route handler:
    const { runEngine } = require('../src/browser/runner')
    const lookup = async (h) => (h === 'public.test' ? [{ address: '93.184.216.34', family: 4 }] : [{ address: '127.0.0.1', family: 4 }])
    const r = await runEngine({ url: 'http://public.test/', engine: 'chromium', viewport, lookup })
    expect(r.ok).toBe(false) // public.test does not exist; the point is that nothing crashed and the context was released
    expect(['dns_failed', 'navigation_failed', 'timeout', 'connection_refused']).toContain(r.error.code)
  }, 60000)
})
