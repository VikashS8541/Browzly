import { describe, it, expect, afterAll, vi } from 'vitest'
import http from 'node:http'
import request from 'supertest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { createApp } = require('../src/app')
const { reportSchema, renderReportHtml, renderPdf } = require('../src/reports/render')
const { createRunnerRegistry, createLocalAdapter } = require('../src/runners/registry')
const { createJobManager } = require('../src/jobs/manager')
const { closeAllBrowsers } = require('../src/browser/engines')

const verify = async (t) => {
  if (t === 'a' || t === 'b') return { id: t, email: `${t}@x.test`, name: t.toUpperCase() }
  throw Object.assign(new Error('bad'), { status: 401 })
}
const auth = (t) => ({ Authorization: `Bearer ${t}` })
const pub = async () => [{ address: '93.184.216.34', family: 4 }]
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms
  while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 10)) }
  throw new Error('timed out')
}

const report = (over = {}) => ({
  title: 'Report for https://a.test/',
  generatedAt: '2026-12-03T10:00:00.000Z',
  session: { url: 'https://a.test/', status: 'completed', startedAt: '2026-12-03T09:59:00.000Z', finishedAt: '2026-12-03T10:00:00.000Z', browsers: ['chromium', 'webkit'], categories: ['javascript', 'accessibility'], viewport: '1366 x 768', kind: 'audit' },
  environment: { platform: 'win32', arch: 'x64', engines: ['Chromium 159'] },
  summary: { total: 2, bySeverity: { error: 1, warning: 1 }, byCategory: { javascript: 1, accessibility: 1 }, byBrowser: { chromium: 2 } },
  findings: [
    { severity: 'error', category: 'javascript', browser: 'chromium', title: 'Uncaught TypeError: x is undefined', count: 3, detail: 'app.js:10:5' },
    { severity: 'warning', category: 'accessibility', browser: 'chromium', title: 'Images must have alternative text (image-alt): 2 elements' },
  ],
  notes: ['Playwright WebKit is a WebKit build, not Safari.'],
  ...over,
})

describe('report schema and HTML', () => {
  it('accepts a normal report and rejects unknown keys, bad enums and oversized data', () => {
    expect(reportSchema.safeParse(report()).success).toBe(true)
    expect(reportSchema.safeParse({ ...report(), extra: 1 }).success).toBe(false)
    expect(reportSchema.safeParse(report({ findings: [{ severity: 'bad', category: 'javascript', title: 'x' }] })).success).toBe(false)
    expect(reportSchema.safeParse(report({ findings: Array.from({ length: 501 }, () => ({ severity: 'info', category: 'css', title: 'x' })) })).success).toBe(false)
    expect(reportSchema.safeParse(report({ title: 'x'.repeat(201) })).success).toBe(false)
    expect(reportSchema.safeParse(report({ generatedAt: 'yesterday' })).success).toBe(false)
  })

  it('escapes every value, so report data can never become markup', () => {
    const evil = '<img src=x onerror=alert(1)><script>alert(2)</script>"\'`'
    const html = renderReportHtml(report({ title: evil, session: { ...report().session, url: evil }, findings: [{ severity: 'error', category: 'javascript', title: evil, detail: evil }], notes: [evil] }))
    expect(html).not.toMatch(/<img|<script/)
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain("default-src 'none'")
  })

  it('states what was and was not recorded', () => {
    const html = renderReportHtml(report({ findings: [], summary: { total: 0, bySeverity: {}, byCategory: {}, byBrowser: {} }, session: { ...report().session, startedAt: null } }))
    expect(html).toContain('This run saved no findings.')
    expect(html).toContain('not recorded')
    expect(html).toContain('Playwright WebKit is a WebKit build, not Safari.')
  })
})

describe('reports route', () => {
  it('requires authentication and valid data', async () => {
    const render = vi.fn(async () => Buffer.from('%PDF-fake'))
    const app = createApp({ verify, reports: { render } })
    expect((await request(app).post('/api/reports/pdf').send(report())).status).toBe(401)
    expect((await request(app).post('/api/reports/pdf').set(auth('a')).send({ nope: 1 })).status).toBe(400)
    expect(render).not.toHaveBeenCalled()
    const ok = await request(app).post('/api/reports/pdf').set(auth('a')).send(report())
    expect(ok.status).toBe(200)
    expect(ok.headers['content-type']).toBe('application/pdf')
    expect(ok.headers['content-disposition']).toContain('attachment')
    expect(ok.headers['cache-control']).toBe('no-store')
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('allows one report at a time per user and does not leak render errors', async () => {
    let release
    const render = vi.fn(() => new Promise((r) => { release = () => r(Buffer.from('%PDF')) }))
    const app = createApp({ verify, reports: { render } })
    const first = request(app).post('/api/reports/pdf').set(auth('a')).send(report()).then((r) => r)
    await until(() => render.mock.calls.length === 1)
    expect((await request(app).post('/api/reports/pdf').set(auth('a')).send(report())).status).toBe(429)
    release()
    expect((await first).status).toBe(200)
    const bad = createApp({ verify, reports: { render: async () => { throw new Error('C:\\secret\\path') } } })
    const r = await request(bad).post('/api/reports/pdf').set(auth('b')).send(report())
    expect(r.status).toBe(500)
    expect(JSON.stringify(r.body)).not.toContain('secret')
  })
})

describe('real PDF rendering', () => {
  const hits = []
  const server = http.createServer((req, res) => { hits.push(req.url); res.end('x') })
  let base
  const ready = new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r() }))
  afterAll(async () => { server.close(); await closeAllBrowsers() })

  it('produces a real multi-page PDF, never runs script and never touches the network', async () => {
    await ready
    const many = Array.from({ length: 120 }, (_, i) => ({ severity: 'warning', category: 'network', browser: 'chromium', title: `Finding ${i} <img src="${base}/pixel-${i}.png"><script>fetch("${base}/js")</script>`, detail: `detail ${i}` }))
    const pdf = await renderPdf(report({ findings: many, summary: { total: 120, bySeverity: { warning: 120 }, byCategory: { network: 120 }, byBrowser: { chromium: 120 } } }))
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.length).toBeGreaterThan(5000)
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length
    expect(pages).toBeGreaterThan(2)
    await new Promise((r) => setTimeout(r, 300))
    expect(hits).toEqual([])
  }, 60000)

  it('works through the API with the real renderer', async () => {
    const app = createApp({ verify })
    const res = await request(app).post('/api/reports/pdf').set(auth('a')).send(report()).buffer(true).parse((r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))) })
    expect(res.status).toBe(200)
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-')
  }, 60000)
})

describe('runner registry and adapters', () => {
  const fakeRemote = (over = {}) => ({
    id: 'fake-remote', label: 'Fake remote', kind: 'remote', description: 'test double',
    available: async () => ({ ok: true, detail: 'ok' }),
    run: vi.fn(async (o) => { o.onProgress({ done: 1, total: 1, message: 'remote ran' }); return { results: [], via: 'fake-remote' } }),
    responsive: vi.fn(async () => ({ via: 'fake-remote' })),
    audit: vi.fn(async () => ({ via: 'fake-remote' })),
    ...over,
  })

  it('validates adapters and rejects duplicates and a missing default', () => {
    expect(() => createRunnerRegistry({ adapters: [{ id: 'Bad Id' }] })).toThrow(/lowercase id/)
    expect(() => createRunnerRegistry({ adapters: [fakeRemote({ audit: undefined })], defaultId: 'fake-remote' })).toThrow(/missing audit/)
    expect(() => createRunnerRegistry({ adapters: [fakeRemote(), fakeRemote()], defaultId: 'fake-remote' })).toThrow(/Duplicate/)
    expect(() => createRunnerRegistry({ adapters: [fakeRemote()] })).toThrow(/Default runner/)
  })

  it('describes each runner with measured availability and survives a broken adapter', async () => {
    const reg = createRunnerRegistry({
      adapters: [createLocalAdapter({ probe: async () => ({ engines: [{ id: 'chromium', label: 'Chromium', available: true, version: '1' }, { id: 'webkit', label: 'WebKit', available: false }] }) }), fakeRemote({ available: async () => { throw new Error('down') } })],
    })
    const d = await reg.describe()
    expect(d.find((r) => r.id === 'local')).toMatchObject({ available: true, default: true, kind: 'local', jobTypes: ['run', 'responsive', 'audit'] })
    expect(d.find((r) => r.id === 'local').engines.map((e) => e.available)).toEqual([true, false])
    expect(d.find((r) => r.id === 'fake-remote')).toMatchObject({ available: false, detail: 'down', default: false })
  })

  const make = (remote) => {
    const manager = createJobManager({ maxRunning: 2 })
    const local = createLocalAdapter({ probe: async () => ({ engines: [{ id: 'chromium', available: true }] }), run: async () => ({ via: 'local' }) })
    const registry = createRunnerRegistry({ adapters: [local, remote] })
    return { manager, app: createApp({ verify, jobs: { manager, registry, lookup: pub } }) }
  }
  const body = (runner) => ({ type: 'run', ...(runner === undefined ? {} : { runner }), params: { url: 'https://a.test/', engines: ['chromium'], viewport: { width: 1024, height: 768 } } })

  it('lists runners over the API (auth required)', async () => {
    const { app } = make(fakeRemote())
    expect((await request(app).get('/api/runners')).status).toBe(401)
    const r = await request(app).get('/api/runners').set(auth('a'))
    expect(r.body.default).toBe('local')
    expect(r.body.runners.map((x) => x.id)).toEqual(['local', 'fake-remote'])
  })

  it('runs a job on the default runner, or on a chosen adapter, through the same interface', async () => {
    const remote = fakeRemote()
    const { app, manager } = make(remote)
    const a = await request(app).post('/api/jobs').set(auth('a')).send(body())
    expect(a.status).toBe(202)
    expect(a.body.job.runner).toBe('local')
    await until(() => manager.get('a', a.body.job.id).status === 'completed')
    expect((await request(app).get(`/api/jobs/${a.body.job.id}/result`).set(auth('a'))).body.via).toBe('local')

    const b = await request(app).post('/api/jobs').set(auth('b')).send(body('fake-remote'))
    expect(b.status).toBe(202)
    expect(b.body.job.runner).toBe('fake-remote')
    await until(() => manager.get('b', b.body.job.id).status === 'completed')
    expect((await request(app).get(`/api/jobs/${b.body.job.id}/result`).set(auth('b'))).body.via).toBe('fake-remote')
    const opts = remote.run.mock.calls[0][0]
    expect(opts).toMatchObject({ url: 'https://a.test/', engines: ['chromium'], allowPrivate: false })
    expect(opts.signal).toBeInstanceOf(AbortSignal)
    expect(typeof opts.onProgress).toBe('function')
  })

  it('refuses unknown runners, bad runner values and unavailable runners; the SSRF check still runs first', async () => {
    const remote = fakeRemote({ available: async () => ({ ok: false }) })
    const { app, manager } = make(remote)
    for (const runner of ['nope', 5, null, {}, '__proto__']) expect((await request(app).post('/api/jobs').set(auth('a')).send(body(runner))).status).toBe(400)
    const down = await request(app).post('/api/jobs').set(auth('a')).send(body('fake-remote'))
    expect(down.status).toBe(503)
    expect(down.body.code).toBe('runner_unavailable')
    expect(manager.list('a')).toHaveLength(0)
    const ssrf = await request(app).post('/api/jobs').set(auth('a')).send({ ...body('fake-remote'), params: { ...body().params, url: 'http://169.254.169.254/' } })
    expect(ssrf.status).toBe(422)
  })
})
