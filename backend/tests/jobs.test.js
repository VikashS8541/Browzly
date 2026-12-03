import { describe, it, expect, afterAll, vi } from 'vitest'
import http from 'node:http'
import request from 'supertest'
import { io as connect } from 'socket.io-client'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { createApp } = require('../src/app')
const { createJobManager } = require('../src/jobs/manager')
const { attachRealtime } = require('../src/realtime/socket')
const { runAudit } = require('../src/browser/audit')
const { runSession } = require('../src/browser/runner')
const { closeAllBrowsers, getBrowser } = require('../src/browser/engines')
const { runResponsive } = require('../src/browser/responsive')

const tokens = { a: { id: 'a', email: 'a@x.test', name: 'A' }, b: { id: 'b', email: 'b@x.test', name: 'B' } }
const verify = async (t) => {
  if (tokens[t]) return tokens[t]
  throw Object.assign(new Error('bad'), { status: 401 })
}
const pub = async () => [{ address: '93.184.216.34', family: 4 }]
const auth = (t) => ({ Authorization: `Bearer ${t}` })
const probe = async () => ({ engines: [{ id: 'chromium', label: 'Chromium', available: true, version: '1' }] })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms = 5000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = await fn()
    if (v) return v
    await wait(10)
  }
  throw new Error('timed out waiting for condition')
}
/** An execute function the test controls: resolves when `release()` is called, rejects with AbortError on cancel. */
function gate() {
  let release
  const p = new Promise((r) => { release = r })
  const execute = ({ signal, progress }) => new Promise((resolve, reject) => {
    progress({ done: 0, total: 2, message: 'started' })
    if (signal.aborted) return reject(new Error('aborted'))
    signal.addEventListener('abort', () => reject(new Error('aborted')))
    p.then(() => resolve({ ok: true }))
  })
  return { execute, release }
}
const submit = (m, userId, g, extra = {}) => m.submit({ userId, type: 'run', url: 'https://a.test/', total: 2, execute: g.execute, ...extra })

describe('job manager', () => {
  it('runs jobs in order, at most maxRunning at once, and reports queue positions', async () => {
    const m = createJobManager({ maxRunning: 1, maxQueued: 5 })
    const g1 = gate(); const g2 = gate(); const g3 = gate()
    const j1 = submit(m, 'u1', g1); const j2 = submit(m, 'u2', g2); const j3 = submit(m, 'u3', g3)
    expect(m.get('u1', j1.id).status).toBe('running')
    expect(m.get('u2', j2.id)).toMatchObject({ status: 'queued', position: 1 })
    expect(m.get('u3', j3.id)).toMatchObject({ status: 'queued', position: 2 })
    g1.release()
    await until(() => m.get('u2', j2.id).status === 'running')
    expect(m.get('u1', j1.id).status).toBe('completed')
    expect(m.get('u3', j3.id).position).toBe(1)
    g2.release(); g3.release()
    await until(() => m.get('u3', j3.id).status === 'completed')
    expect(m.result('u3', j3.id).result).toEqual({ ok: true })
  })

  it('allows one active job per user and refuses when the queue is full', () => {
    const m = createJobManager({ maxRunning: 1, maxQueued: 1 })
    submit(m, 'u1', gate())
    expect(() => submit(m, 'u1', gate())).toThrow(/already have a test/)
    submit(m, 'u2', gate())
    expect(() => submit(m, 'u3', gate())).toThrow(/queue is full/)
    m.shutdown()
  })

  it('cancels a queued job without ever running it', async () => {
    const m = createJobManager({ maxRunning: 1 })
    const g1 = gate(); const execute = vi.fn()
    submit(m, 'u1', g1)
    const q = m.submit({ userId: 'u2', type: 'run', url: 'https://a.test/', total: 1, execute })
    expect(m.cancel('u2', q.id).status).toBe('cancelled')
    g1.release()
    await until(() => m.stats().running === 0)
    expect(execute).not.toHaveBeenCalled()
    // the user is free again
    expect(() => m.submit({ userId: 'u2', type: 'run', url: 'https://a.test/', total: 1, execute: async () => 1 })).not.toThrow()
  })

  it('cancels a running job by aborting its signal, and drops the result', async () => {
    const m = createJobManager({ maxRunning: 1 })
    const g = gate()
    const j = submit(m, 'u1', g)
    expect(m.cancel('u1', j.id).progress.message).toBe('Cancelling')
    await until(() => m.get('u1', j.id).status === 'cancelled')
    expect(m.result('u1', j.id).result).toBeNull()
    expect(m.stats().running).toBe(0)
  })

  it('releases a cancelled job that does not stop by itself', async () => {
    vi.useFakeTimers()
    try {
      const m = createJobManager({ maxRunning: 1 })
      const j = m.submit({ userId: 'u1', type: 'run', url: 'https://a.test/', total: 1, execute: () => new Promise(() => {}) })
      m.cancel('u1', j.id)
      await vi.advanceTimersByTimeAsync(10500)
      expect(m.get('u1', j.id).status).toBe('cancelled')
      expect(m.stats().running).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('records failures with a safe message and does not leak internals', async () => {
    const m = createJobManager()
    const a = m.submit({ userId: 'u1', type: 'run', url: 'x', total: 1, execute: async () => { throw Object.assign(new Error('The test runner is busy. Try again in a moment.'), { status: 503, code: 'busy' }) } })
    await until(() => m.get('u1', a.id).status === 'failed')
    expect(m.get('u1', a.id).error.code).toBe('busy')
    const b = m.submit({ userId: 'u1', type: 'run', url: 'x', total: 1, execute: async () => { throw new Error('ENOENT /secret/path') } })
    await until(() => m.get('u1', b.id).status === 'failed')
    expect(m.get('u1', b.id).error.message).toBe('The test failed unexpectedly')
  })

  it('clamps progress, hides other users jobs, expires results and keeps few results', async () => {
    vi.useFakeTimers()
    try {
      const m = createJobManager({ resultTtlMs: 1000, keepResults: 1 })
      const seen = []
      m.events.on('update', (e) => seen.push(e.job.progress))
      const j = m.submit({ userId: 'u1', type: 'run', url: 'x', total: 2, execute: async ({ progress }) => { progress({ done: 99, total: 2, message: 'm'.repeat(500) }); return { big: 1 } } })
      await vi.advanceTimersByTimeAsync(1)
      expect(seen.some((p) => p.done === 2 && p.message.length === 120)).toBe(true)
      expect(m.get('other', j.id)).toBeNull()
      expect(m.cancel('other', j.id)).toBeNull()
      expect(m.result('u1', j.id).result).toEqual({ big: 1 })
      const j2 = m.submit({ userId: 'u1', type: 'run', url: 'x', total: 1, execute: async () => ({ second: 1 }) })
      await vi.advanceTimersByTimeAsync(1)
      expect(m.result('u1', j.id).result).toBeNull() // only the latest result is kept
      expect(m.result('u1', j2.id).result).toEqual({ second: 1 })
      await vi.advanceTimersByTimeAsync(1500)
      expect(m.result('u1', j2.id).result).toBeNull()
      expect(m.get('u1', j2.id).hasResult).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('jobs routes', () => {
  const body = (over = {}) => ({ type: 'audit', params: { url: 'https://a.test/', engines: ['chromium'], viewport: { width: 1024, height: 768 }, checks: ['accessibility'], ...over } })
  const make = (runners) => {
    const manager = createJobManager({ maxRunning: 1, maxQueued: 2 })
    return { manager, app: createApp({ verify, jobs: { manager, runners: { ...runners, probe }, lookup: pub } }) }
  }

  it('requires authentication', async () => {
    const { app } = make({})
    expect((await request(app).post('/api/jobs').send(body())).status).toBe(401)
    expect((await request(app).get('/api/jobs')).status).toBe(401)
  })

  it('validates type, payload and target before queueing anything', async () => {
    const run = vi.fn()
    const { app, manager } = make({ audit: run })
    expect((await request(app).post('/api/jobs').set(auth('a')).send({ type: 'constructor', params: {} })).status).toBe(400)
    expect((await request(app).post('/api/jobs').set(auth('a')).send({ type: 'nope', params: {} })).status).toBe(400)
    expect((await request(app).post('/api/jobs').set(auth('a')).send(body({ engines: [] }))).status).toBe(400)
    expect((await request(app).post('/api/jobs').set(auth('a')).send(body({ viewport: { width: 10, height: 10 } }))).status).toBe(400)
    const ssrf = await request(app).post('/api/jobs').set(auth('a')).send(body({ url: 'http://169.254.169.254/' }))
    expect(ssrf.status).toBe(422)
    const dup = await request(app).post('/api/jobs').set(auth('a')).send({ type: 'responsive', params: { url: 'https://a.test/', engines: ['chromium'], viewports: [{ id: 'x', width: 300, height: 600 }, { id: 'x', width: 400, height: 600 }] } })
    expect(dup.status).toBe(400)
    expect(run).not.toHaveBeenCalled()
    expect(manager.list('a')).toHaveLength(0)
  })

  it('queues a job, reports progress, returns the result to its owner only, and cancels', async () => {
    const g = gate()
    const { app, manager } = make({ audit: g.execute && (async (opts) => { await g.execute({ signal: opts.signal, progress: opts.onProgress }); return { url: opts.url, results: [] } }) })
    const created = await request(app).post('/api/jobs').set(auth('a')).send(body())
    expect(created.status).toBe(202)
    const id = created.body.job.id
    expect(created.body.job).not.toHaveProperty('userId')
    expect((await request(app).get(`/api/jobs/${id}/result`).set(auth('a'))).status).toBe(409)
    expect((await request(app).post('/api/jobs').set(auth('a')).send(body())).status).toBe(429)
    expect((await request(app).get(`/api/jobs/${id}`).set(auth('b'))).status).toBe(404)
    expect((await request(app).get(`/api/jobs/${id}/result`).set(auth('b'))).status).toBe(404)
    expect((await request(app).post(`/api/jobs/${id}/cancel`).set(auth('b'))).status).toBe(404)
    await until(() => manager.get('a', id).progress.message === 'started')
    g.release()
    await until(() => manager.get('a', id).status === 'completed')
    const result = await request(app).get(`/api/jobs/${id}/result`).set(auth('a'))
    expect(result.status).toBe(200)
    expect(result.body.url).toBe('https://a.test/')
    expect((await request(app).get('/api/jobs').set(auth('a'))).body.jobs[0].id).toBe(id)

    const g2 = gate()
    const { app: app2 } = make({ audit: async (opts) => { await g2.execute({ signal: opts.signal, progress: opts.onProgress }); return {} } })
    const j = (await request(app2).post('/api/jobs').set(auth('a')).send(body())).body.job
    const c = await request(app2).post(`/api/jobs/${j.id}/cancel`).set(auth('a'))
    expect(c.status).toBe(200)
    await until(async () => (await request(app2).get(`/api/jobs/${j.id}`).set(auth('a'))).body.job.status === 'cancelled')
    expect((await request(app2).get(`/api/jobs/${j.id}/result`).set(auth('a'))).status).toBe(409)
  })
})

describe('realtime', () => {
  async function start() {
    const manager = createJobManager({ maxRunning: 2 })
    const app = createApp({ verify, jobs: { manager, runners: { probe, audit: async (o) => { o.onProgress({ done: 1, total: 2, message: 'half' }); return {} } }, lookup: pub } })
    const server = http.createServer(app)
    const rt = attachRealtime(server, { manager, verify, origins: ['http://localhost:5173'], maxPerUser: 2 })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const url = `http://127.0.0.1:${server.address().port}`
    const clients = []
    const client = (token) => {
      const s = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false })
      clients.push(s)
      return s
    }
    const stop = async () => { clients.forEach((c) => c.close()); await rt.close(); server.closeAllConnections?.(); server.close() }
    return { url, client, manager, stop }
  }

  it('rejects sockets without a valid token', async () => {
    const t = await start()
    for (const token of [undefined, 'nope', 'x'.repeat(5000)]) {
      const s = t.client(token)
      const err = await new Promise((r) => s.on('connect_error', r))
      expect(err.message).toBe('unauthorized')
    }
    await t.stop()
  })

  it('pushes job updates to the owner and to nobody else, and caps connections per user', async () => {
    const t = await start()
    const a1 = t.client('a'); const b = t.client('b')
    await Promise.all([a1, b].map((s) => new Promise((r) => s.on('connect', r))))
    const gotA = []; const gotB = []
    a1.on('job:update', (j) => gotA.push(j)); b.on('job:update', (j) => gotB.push(j))
    const res = await request(t.url).post('/api/jobs').set(auth('a')).send({ type: 'audit', params: { url: 'https://a.test/', engines: ['chromium'], viewport: { width: 1024, height: 768 }, checks: ['performance'] } })
    expect(res.status).toBe(202)
    await until(() => gotA.some((j) => j.status === 'completed'))
    expect(gotA.map((j) => j.status)).toEqual(expect.arrayContaining(['queued', 'running', 'completed']))
    expect(gotA.some((j) => j.progress.message === 'half')).toBe(true)
    expect(gotA.every((j) => !('userId' in j) && !('result' in j))).toBe(true)
    expect(gotB).toHaveLength(0)
    const a2 = t.client('a'); await new Promise((r) => a2.on('connect', r))
    const a3 = t.client('a')
    expect((await new Promise((r) => a3.on('connect_error', r))).message).toBe('too_many_connections')
    await t.stop()
  })
})

describe('real browsers', () => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(req.url.startsWith('/slow') ? '<title>slow</title><script>var x=new XMLHttpRequest();x.open("GET","/hang");x.send()</script>' : '<title>ok</title><h1>ok</h1>')
  })
  let base
  const ready = new Promise((r) => server.listen(0, '127.0.0.1', () => { base = `http://127.0.0.1:${server.address().port}`; r() }))
  afterAll(async () => { server.closeAllConnections?.(); server.close(); await closeAllBrowsers() })

  it('reports per-engine progress from real runs', async () => {
    await ready
    const events = []
    const out = await runSession({ url: base + '/', engines: ['chromium', 'firefox'], viewport: { width: 800, height: 600 }, screenshot: false, allowPrivate: true, onProgress: (p) => events.push(p) })
    expect(out.results.every((r) => r.ok)).toBe(true)
    expect(events[0]).toMatchObject({ done: 0, total: 2 })
    expect(events.at(-1)).toMatchObject({ done: 2, total: 2 })
    expect(events.map((e) => e.done)).toEqual([...events.map((e) => e.done)].sort())
    const audit = []
    await runAudit({ url: base + '/', engines: ['chromium'], viewport: { width: 800, height: 600 }, checks: ['performance'], allowPrivate: true, onProgress: (p) => audit.push(p.message) })
    expect(audit.at(-1)).toMatch(/finished/)
  }, 60000)

  it('cancelling a running job stops the real browser work quickly', async () => {
    await ready
    const m = createJobManager({ maxRunning: 1 })
    const j = m.submit({ userId: 'u', type: 'audit', url: base, total: 1, execute: (ctx) => runAudit({ url: base + '/slow', engines: ['chromium'], viewport: { width: 800, height: 600 }, checks: ['accessibility'], allowPrivate: true, signal: ctx.signal, onProgress: ctx.progress }) })
    await until(() => /Auditing/.test(m.get('u', j.id).progress.message), 15000)
    const t0 = Date.now()
    m.cancel('u', j.id)
    await until(() => m.get('u', j.id).status === 'cancelled', 8000)
    expect(Date.now() - t0).toBeLessThan(6000)
    expect(m.stats().running).toBe(0)
  }, 60000)

  it('cancelling leaves no browser contexts behind, even for units that were still queued', async () => {
    await ready
    const ac = new AbortController()
    const progress = []
    const viewports = [1920, 1366, 1024, 768, 430, 390, 375, 320].map((w) => ({ id: 'w' + w, width: w, height: 700 }))
    const run = runResponsive({ url: base + '/slow', engines: ['chromium', 'firefox'], viewports, fullPage: false, allowPrivate: true, signal: ac.signal, maxConcurrent: 2, onProgress: (p) => progress.push(p) })
    await until(() => progress.length >= 2, 20000)
    ac.abort()
    const out = await run
    const flat = out.results.flatMap((r) => r.viewports)
    expect(flat.filter((v) => !v.ok && v.error.code === 'cancelled').length).toBeGreaterThan(0)
    for (const engine of ['chromium', 'firefox']) {
      const b = await getBrowser(engine)
      await until(() => b.contexts().length === 0, 15000)
    }
    await wait(1500) // nothing may start late and reopen a context
    for (const engine of ['chromium', 'firefox']) expect((await getBrowser(engine)).contexts().length).toBe(0)
  }, 90000)
})

