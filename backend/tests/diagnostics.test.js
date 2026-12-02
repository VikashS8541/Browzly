import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import http from 'node:http'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { runSession } = require('../src/browser/runner')
const { closeAllBrowsers } = require('../src/browser/engines')
const { deriveIssues, summarizeNetwork } = require('../src/diagnostics/issues')
const { redactHeaders } = require('../src/browser/guardedContext')

const PAGE = `<!doctype html><title>Diag</title>
<link rel="stylesheet" href="/style.css">
<img src="/missing.png" alt="">
<script src="/ok.js"></script>
<script>
  console.error('boom-console')
  console.warn('boom-warning')
  console.log('plain-log')
  setTimeout(() => { throw new Error('boom-uncaught') }, 20)
  Promise.reject(new Error('boom-reject'))
  fetch('/api/fail').catch(() => {})
  fetch('/api/slowish')
</script>`

let server
let base
beforeAll(async () => {
  server = http.createServer((req, res) => {
    const send = (code, type, body, extra = {}) => { res.writeHead(code, { 'content-type': type, ...extra }); res.end(body) }
    if (req.url === '/') return send(200, 'text/html', PAGE, { 'set-cookie': 'session=SECRET123; HttpOnly' })
    if (req.url === '/style.css') return send(200, 'text/css', 'body{margin:0}')
    if (req.url === '/ok.js') return send(200, 'application/javascript', 'window.ok=1')
    if (req.url === '/api/fail') return send(500, 'application/json', '{"error":"nope"}')
    if (req.url === '/api/slowish') return setTimeout(() => send(200, 'application/json', '{"a":1}'), 150)
    if (req.url === '/gone') return send(404, 'text/html', '<title>Gone</title>gone')
    return send(404, 'text/plain', 'no')
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})
afterAll(async () => {
  server.closeAllConnections?.()
  server.close()
  await closeAllBrowsers()
})

const vp = { width: 800, height: 600 }

describe('real diagnostics collection', () => {
  it.each(['chromium', 'firefox', 'webkit'])('%s: collects console, uncaught errors, rejections and the full network log', async (engine) => {
    const { results } = await runSession({ url: base + '/', engines: [engine], viewport: vp, allowPrivate: true, observeMs: 600, screenshot: false })
    const r = results[0]
    expect(r.ok).toBe(true)
    expect(r.screenshot).toBeNull() // screenshot: false is honoured
    const d = r.diagnostics

    expect(d.errors.map((e) => e.message).join('|')).toContain('boom-uncaught')
    expect(d.errors.find((e) => /boom-uncaught/.test(e.message)).tMs).toBeGreaterThan(0)
    expect(d.rejections.map((e) => e.message)).toContain('boom-reject')
    expect(d.console.entries.some((m) => m.type === 'error' && m.text === 'boom-console')).toBe(true)
    expect(d.console.entries.some((m) => m.type === 'warning' && m.text === 'boom-warning')).toBe(true)
    expect(d.console.counts.log).toBeGreaterThanOrEqual(1)
    // the secret rejection marker never leaks into the console list
    expect(JSON.stringify(d.console.entries)).not.toContain('__browzly_rejection_')

    const net = d.network.entries
    const byUrl = (p) => net.find((n) => n.url === base + p)
    expect(byUrl('/')).toMatchObject({ method: 'GET', type: 'document', isNavigation: true, status: 200, mimeType: 'text/html' })
    expect(byUrl('/style.css')).toMatchObject({ type: 'stylesheet', status: 200, size: 14 })
    expect(byUrl('/ok.js')).toMatchObject({ type: 'script', status: 200 })
    expect(byUrl('/missing.png')).toMatchObject({ type: 'image', status: 404 })
    expect(byUrl('/api/fail')).toMatchObject({ status: 500 })
    expect(byUrl('/api/slowish').durationMs).toBeGreaterThanOrEqual(100)
    expect(byUrl('/api/slowish').startMs).toBeGreaterThanOrEqual(0)
    // sensitive headers are redacted, ordinary ones kept
    expect(byUrl('/').responseHeaders['set-cookie']).toBe('[redacted]')
    expect(byUrl('/').responseHeaders['content-type']).toContain('text/html')
    expect(JSON.stringify(net)).not.toContain('SECRET123')
    expect(d.network.totals).toMatchObject({ requests: net.length })
    expect(d.network.totals.failed).toBeGreaterThanOrEqual(2)

    const titles = d.issues.map((i) => i.title)
    expect(titles.some((t) => t.startsWith('Uncaught') && t.includes('boom-uncaught'))).toBe(true)
    expect(titles).toContain('Unhandled promise rejection: boom-reject')
    expect(titles).toContain('console.error: boom-console')
    expect(titles).toContain('console.warning: boom-warning')
    expect(titles.some((t) => t.startsWith('HTTP 404:') && t.includes('/missing.png'))).toBe(true)
    expect(titles.some((t) => t.startsWith('HTTP 500:') && t.includes('/api/fail'))).toBe(true)
    // the browser's own "Failed to load resource" console lines are not double counted as JavaScript findings
    expect(titles.some((t) => /Failed to load resource/.test(t))).toBe(false)
  }, 90000)

  it('records the failed main document and its console even when navigation does not succeed', async () => {
    const { results } = await runSession({ url: base + '/gone', engines: ['chromium'], viewport: vp, allowPrivate: true })
    const r = results[0]
    expect(r.ok).toBe(true) // an HTTP 404 page still loads
    expect(r.diagnostics.issues.find((i) => i.title.startsWith('HTTP 404'))).toMatchObject({ category: 'network', severity: 'critical' })
  }, 60000)

  it('keeps network evidence for a refused connection', async () => {
    const dead = http.createServer().listen(0, '127.0.0.1')
    await new Promise((r) => dead.once('listening', r))
    const port = dead.address().port
    dead.close()
    const { results } = await runSession({ url: `http://127.0.0.1:${port}/`, engines: ['chromium'], viewport: vp, allowPrivate: true })
    const r = results[0]
    expect(r.ok).toBe(false)
    expect(r.diagnostics.network.entries[0]).toMatchObject({ isNavigation: true, error: 'Connection refused' })
    expect(r.diagnostics.issues[0]).toMatchObject({ category: 'network', severity: 'critical' })
  }, 60000)
})

describe('deriveIssues (pure)', () => {
  const n = (over) => ({ id: 1, method: 'GET', url: 'https://a.test/x.js', type: 'script', isNavigation: false, startMs: 0, durationMs: 10, status: 200, size: 100, ...over })

  it('merges duplicates with a count and orders by severity', () => {
    const issues = deriveIssues({
      errors: [{ message: 'x is undefined' }, { message: 'x is undefined' }],
      consoleEntries: [{ type: 'warning', text: 'careful' }],
      network: [n({ status: 502, isNavigation: true })],
    })
    expect(issues[0]).toMatchObject({ severity: 'critical', category: 'network' })
    const err = issues.find((i) => i.title === 'Uncaught x is undefined')
    expect(err.count).toBe(2)
    expect(issues.at(-1).severity).toBe('warning')
  })

  it('classifies CORS/CSP and mixed content as network findings, not JavaScript', () => {
    const issues = deriveIssues({
      pageUrl: 'https://a.test/',
      consoleEntries: [
        { type: 'error', text: "Access to fetch at 'https://b.test' from origin 'https://a.test' has been blocked by CORS policy" },
        { type: 'error', text: "Refused to load the script because it violates the following Content Security Policy directive: script-src 'self'" },
        { type: 'warning', text: 'Mixed Content: The page was loaded over HTTPS but requested an insecure image' },
      ],
      network: [n({ url: 'http://a.test/logo.png', type: 'image' })],
    })
    expect(issues.every((i) => i.category === 'network')).toBe(true)
    expect(issues.some((i) => i.title.startsWith('Blocked by browser security policy'))).toBe(true)
    expect(issues.filter((i) => i.title.startsWith('Mixed content')).length).toBe(2)
  })

  it('flags slow and large responses as warnings and blocked requests as Browzly blocks', () => {
    const issues = deriveIssues({
      network: [n({ durationMs: 4200, url: 'https://a.test/slow' }), n({ size: 3 * 1048576, url: 'https://a.test/big' }), n({ blocked: 'Private address', status: null, url: 'http://127.0.0.1/' })],
    })
    expect(issues.map((i) => i.title).sort()).toEqual([
      expect.stringContaining('Blocked by Browzly'), expect.stringContaining('Large response (3.0 MB)'), expect.stringContaining('Slow response (4.2 s)'),
    ].sort())
    expect(issues.every((i) => i.severity === 'warning')).toBe(true)
  })

  it('reports nothing for a clean page', () => {
    expect(deriveIssues({ consoleEntries: [{ type: 'log', text: 'hi' }, { type: 'info', text: 'hi' }], network: [n(), n({ status: 304 }), n({ status: 301, redirectTo: 'https://a.test/y' })] })).toEqual([])
  })

  it('summarises the network log', () => {
    const t = summarizeNetwork([n({ size: 10 }), n({ type: 'image', size: 5, status: 404 }), n({ error: 'Timed out', status: null }), n({ blocked: 'x', status: null })])
    expect(t).toMatchObject({ requests: 4, failed: 2, blocked: 1, bytes: 215, byType: { script: 3, image: 1 } })
  })
})

describe('redactHeaders', () => {
  it('never keeps credentials or cookies and bounds sizes', () => {
    const out = redactHeaders({ Cookie: 'a=b', 'Set-Cookie': 'x', Authorization: 'Bearer t', 'X-Api-Key': 'k', accept: 'text/html', long: 'x'.repeat(1000) })
    expect(out.Cookie).toBe('[redacted]')
    expect(out['Set-Cookie']).toBe('[redacted]')
    expect(out.Authorization).toBe('[redacted]')
    expect(out['X-Api-Key']).toBe('[redacted]')
    expect(out.accept).toBe('text/html')
    expect(out.long.length).toBe(400)
    expect(redactHeaders(undefined)).toEqual({})
  })
})
