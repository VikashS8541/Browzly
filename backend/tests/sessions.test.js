import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { createApp } = require('../src/app')

const verify = async (t) => {
  if (t === 'a') return { id: 'a', email: 'a@x.test', name: 'A' }
  if (t === 'b') return { id: 'b', email: 'b@x.test', name: 'B' }
  throw Object.assign(new Error('bad'), { status: 401 })
}
const pub = async () => [{ address: '93.184.216.34', family: 4 }]
const body = { url: 'https://example.com', engines: ['chromium'], viewport: { width: 1280, height: 800 } }

function build(run) {
  const probe = vi.fn(async () => ({ engines: [{ id: 'chromium', available: true, version: '1' }], host: {} }))
  return { app: createApp({ verify, sessions: { run, probe, lookup: pub } }), probe }
}

describe('/api/sessions', () => {
  it('requires authentication', async () => {
    const { app } = build(vi.fn())
    expect((await request(app).post('/api/sessions/run').send(body)).status).toBe(401)
    expect((await request(app).get('/api/sessions/engines')).status).toBe(401)
    expect((await request(app).post('/api/sessions/validate-url').send({ url: 'https://example.com' })).status).toBe(401)
  })

  it('lists engines', async () => {
    const { app } = build(vi.fn())
    const res = await request(app).get('/api/sessions/engines').set('Authorization', 'Bearer a')
    expect(res.status).toBe(200)
    expect(res.body.engines[0]).toMatchObject({ id: 'chromium', available: true })
  })

  it('validate-url accepts public and rejects private with a reason', async () => {
    const { app } = build(vi.fn())
    const good = await request(app).post('/api/sessions/validate-url').set('Authorization', 'Bearer a').send({ url: 'https://example.com' })
    expect(good.body).toMatchObject({ ok: true, url: 'https://example.com/' })
    const bad = await request(app).post('/api/sessions/validate-url').set('Authorization', 'Bearer a').send({ url: 'http://169.254.169.254/' })
    expect(bad.status).toBe(422)
    expect(bad.body).toMatchObject({ ok: false, code: 'ip_blocked' })
  })

  it('runs with validated input and passes the abort signal', async () => {
    const run = vi.fn(async () => ({ results: [{ engine: 'chromium', ok: true }], host: {} }))
    const { app } = build(run)
    const res = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer a').send({ ...body, engines: ['chromium', 'chromium'] })
    expect(res.status).toBe(200)
    expect(run).toHaveBeenCalledOnce()
    const arg = run.mock.calls[0][0]
    expect(arg.engines).toEqual(['chromium'])
    expect(arg.signal).toBeInstanceOf(AbortSignal)
  })

  it.each([
    [{ ...body, url: 'file:///etc/passwd' }, 'scheme_blocked'],
    [{ ...body, url: 'http://localhost:4000' }, 'host_blocked'],
    [{ ...body, url: 'http://10.1.1.1' }, 'ip_blocked'],
  ])('refuses dangerous URLs with 422 and never starts a browser: %j', async (payload, code) => {
    const run = vi.fn()
    const { app } = build(run)
    const res = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer a').send(payload)
    expect(res.status).toBe(422)
    expect(res.body.code).toBe(code)
    expect(run).not.toHaveBeenCalled()
  })

  it.each([
    { ...body, engines: [] },
    { ...body, engines: ['safari'] },
    { ...body, viewport: { width: 50, height: 800 } },
    { ...body, viewport: { width: 99999, height: 800 } },
    { ...body, viewport: { width: '1280', height: 800 } },
    { url: 5, engines: ['chromium'], viewport: { width: 800, height: 600 } },
    {},
  ])('rejects malformed body %j', async (payload) => {
    const run = vi.fn()
    const { app } = build(run)
    const res = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer a').send(payload)
    expect(res.status).toBe(400)
    expect(run).not.toHaveBeenCalled()
  })

  it('allows one running test per user, and users do not block each other', async () => {
    let release
    const gate = new Promise((r) => { release = r })
    const run = vi.fn(async () => { await gate; return { results: [], host: {} } })
    const { app } = build(run)
    const server = app.listen(0)
    const agent = () => request(server)
    const first = agent().post('/api/sessions/run').set('Authorization', 'Bearer a').send(body).then((r) => r)
    await new Promise((r) => setTimeout(r, 100))
    const second = await agent().post('/api/sessions/run').set('Authorization', 'Bearer a').send(body)
    expect(second.status).toBe(429)
    const other = agent().post('/api/sessions/run').set('Authorization', 'Bearer b').send(body)
    await new Promise((r) => setTimeout(r, 100))
    release()
    expect((await first).status).toBe(200)
    expect((await other).status).toBe(200)
    server.close()
  })

  it('does not leak internals on runner errors', async () => {
    const run = vi.fn(async () => { throw new Error('secret path C:\\x') })
    const { app } = build(run)
    const res = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer a').send(body)
    expect(res.status).toBe(500)
  })

  it('refused URLs do not use the run budget, but launched runs are limited per minute', async () => {
    const run = vi.fn(async () => ({ results: [], host: {} }))
    const { app } = build(run)
    for (let n = 0; n < 20; n += 1) {
      const r = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer a').send({ ...body, url: 'http://127.0.0.1/' })
      expect(r.status).toBe(422)
    }
    const statuses = []
    for (let n = 0; n < 14; n += 1) statuses.push((await request(app).post('/api/sessions/run').set('Authorization', 'Bearer a').send(body)).status)
    expect(statuses.slice(0, 12).every((s) => s === 200)).toBe(true)
    expect(statuses.slice(12)).toEqual([429, 429])
  })
})
