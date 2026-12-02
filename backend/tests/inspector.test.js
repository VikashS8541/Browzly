import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import http from 'node:http'
import request from 'supertest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { createInspectorManager } = require('../src/inspector/manager')
const { closeAllBrowsers } = require('../src/browser/engines')
const { createApp } = require('../src/app')

const PAGE = `<!doctype html><title>Inspect me</title>
<style>
  body { margin: 0; font-family: sans-serif }
  #hero { padding: 20px; margin: 10px; color: rgb(10, 20, 30); background: rgb(240, 240, 240) }
  .card { width: 200px; height: 80px; background: rgb(200, 50, 50) }
  @media (max-width: 500px) { #hero { color: rgb(0, 128, 0) } }
</style>
<div id="hero"><h1 class="title big">Hello</h1><p>Some <b>bold</b> text</p></div>
<div class="card" data-x="1"></div>
<script>document.title += ' !'</script>`

let server
let base
beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/') { res.setHeader('content-type', 'text/html'); return res.end(PAGE) }
    res.statusCode = 404; res.end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/`
})
afterAll(async () => {
  server.closeAllConnections?.()
  server.close()
  await closeAllBrowsers()
})

const vp = { width: 800, height: 600 }
const mk = (opts = {}) => createInspectorManager({ allowPrivate: true, ...opts })

describe('inspector manager (real browser)', () => {
  it.each(['chromium', 'firefox', 'webkit'])('%s: opens a page, reads the DOM, picks an element and reports computed styles', async (engine) => {
    const m = mk()
    const { session, snapshot } = await m.open({ userId: 'u1', url: base, engine, viewport: vp })
    try {
      expect(session).toMatchObject({ engine, status: 200, title: 'Inspect me !' })
      expect(Buffer.from(snapshot.base64, 'base64').subarray(1, 4).toString()).toBe('PNG')
      expect(snapshot.viewport).toEqual(vp)

      const { dom } = await m.dom(session.id, 'u1')
      expect(dom.root.t).toBe('html')
      const body = dom.root.ch.find((n) => n.t === 'body')
      expect(body.ch.map((n) => n.t)).toEqual(['div', 'div']) // script/style are not listed
      const hero = body.ch[0]
      expect(hero).toMatchObject({ i: 'hero' })
      expect(hero.ch[0]).toMatchObject({ t: 'h1', c: 'title big', x: 'Hello' })

      const picked = (await m.pick(session.id, 'u1', { x: 400, y: 60 })).element // inside #hero
      expect(['hero', null]).toContain(picked.id) // may hit h1/p depending on layout; verify below by path
      const { element } = await m.element(session.id, 'u1', [1, 0]) // body > #hero
      expect(element).toMatchObject({ tag: 'div', id: 'hero', selector: '#hero' })
      expect(element.computed.color).toBe('rgb(10, 20, 30)')
      expect(element.box.padding).toEqual([20, 20, 20, 20])
      expect(element.box.margin).toEqual([10, 10, 10, 10])
      expect(element.rect).toMatchObject({ x: 10, y: 10 })

      const card = (await m.element(session.id, 'u1', [1, 1])).element
      expect(card).toMatchObject({ classes: ['card'], selector: 'html > body > div.card:nth-of-type(2)' })
      expect(card.attributes).toContainEqual(['data-x', '1'])
      expect(card.computed.width).toBe('200px')

      const hit = (await m.pick(session.id, 'u1', { x: 50, y: card.rect.y + 40 })).element
      expect(hit.path).toEqual([1, 1])
    } finally {
      await m.closeAll()
    }
  }, 90000)

  it('injects CSS and the change is real (computed style + pixels), and can be reset', async () => {
    const m = mk()
    const { session, snapshot: before } = await m.open({ userId: 'u1', url: base, engine: 'chromium', viewport: vp })
    try {
      const res = await m.css(session.id, 'u1', '.card { background: rgb(0, 0, 255) !important; height: 120px }')
      expect(res.rules).toBe(1)
      expect((await m.element(session.id, 'u1', [1, 1])).element.computed['background-color']).toBe('rgb(0, 0, 255)')
      expect(res.snapshot.base64).not.toBe(before.base64)
      expect(res.session.cssRules).toBe(1)
      // the tool-owned <style> is hidden from the DOM tree
      expect(JSON.stringify((await m.dom(session.id, 'u1')).dom)).not.toContain('__browzly_injected')

      const reset = await m.css(session.id, 'u1', '')
      expect((await m.element(session.id, 'u1', [1, 1])).element.computed['background-color']).toBe('rgb(200, 50, 50)')
      expect(reset.session.cssRules).toBeNull()
      expect(reset.snapshot.base64).toBe(before.base64)
    } finally {
      await m.closeAll()
    }
  }, 60000)

  it('resizing the viewport re-runs the page media queries', async () => {
    const m = mk()
    const { session } = await m.open({ userId: 'u1', url: base, engine: 'chromium', viewport: vp })
    try {
      expect((await m.element(session.id, 'u1', [1, 0])).element.computed.color).toBe('rgb(10, 20, 30)')
      const r = await m.viewport(session.id, 'u1', { width: 400, height: 700 })
      expect(r.snapshot.viewport).toEqual({ width: 400, height: 700 })
      expect((await m.element(session.id, 'u1', [1, 0])).element.computed.color).toBe('rgb(0, 128, 0)')
    } finally {
      await m.closeAll()
    }
  }, 60000)

  it('hides sessions from other users and replaces a user\'s previous session', async () => {
    const m = mk()
    const a = await m.open({ userId: 'a', url: base, engine: 'chromium', viewport: vp })
    try {
      await expect(m.dom(a.session.id, 'b')).rejects.toMatchObject({ status: 404 })
      await expect(m.close(a.session.id, 'b')).rejects.toMatchObject({ status: 404 })
      await expect(m.css(a.session.id, 'b', 'body{}')).rejects.toMatchObject({ status: 404 })
      const again = await m.open({ userId: 'a', url: base, engine: 'chromium', viewport: vp })
      expect(m.size).toBe(1)
      await expect(m.dom(a.session.id, 'a')).rejects.toMatchObject({ status: 404 }) // the old one is gone
      expect((await m.dom(again.session.id, 'a')).dom.root.t).toBe('html')
    } finally {
      await m.closeAll()
    }
  }, 60000)

  it('enforces a global session cap', async () => {
    const m = mk({ maxSessions: 1 })
    await m.open({ userId: 'a', url: base, engine: 'chromium', viewport: vp })
    try {
      await expect(m.open({ userId: 'b', url: base, engine: 'chromium', viewport: vp })).rejects.toMatchObject({ status: 503 })
    } finally {
      await m.closeAll()
    }
  }, 60000)

  it('expires idle sessions and releases them', async () => {
    const m = mk({ idleMs: 4000 })
    const a = await m.open({ userId: 'a', url: base, engine: 'chromium', viewport: vp })
    await new Promise((r) => setTimeout(r, 4600))
    expect(m.size).toBe(0)
    await expect(m.dom(a.session.id, 'a')).rejects.toMatchObject({ status: 404 })
  }, 60000)

  it('refuses private targets by default and unreachable pages fail cleanly without leaking a session', async () => {
    const m = createInspectorManager({})
    await expect(m.open({ userId: 'a', url: base, engine: 'chromium', viewport: vp })).rejects.toMatchObject({ code: 'ip_blocked' })
    const dead = http.createServer().listen(0, '127.0.0.1')
    await new Promise((r) => dead.once('listening', r))
    const port = dead.address().port
    dead.close()
    const m2 = mk()
    await expect(m2.open({ userId: 'a', url: `http://127.0.0.1:${port}/`, engine: 'chromium', viewport: vp })).rejects.toMatchObject({ code: 'connection_refused' })
    expect(m2.size).toBe(0)
  }, 60000)

  it('rejects oversized CSS', async () => {
    const m = mk()
    const { session } = await m.open({ userId: 'a', url: base, engine: 'chromium', viewport: vp })
    try {
      await expect(m.css(session.id, 'a', 'a{}'.repeat(40000))).rejects.toMatchObject({ status: 413 })
    } finally {
      await m.closeAll()
    }
  }, 60000)
})

describe('/api/inspector routes', () => {
  const verify = async (t) => {
    if (t === 'a') return { id: 'a', email: 'a@x.test', name: 'A' }
    throw Object.assign(new Error('bad'), { status: 401 })
  }
  const fake = {
    validate: async () => {},
    open: async () => ({ session: { id: 'x' }, snapshot: {} }),
    dom: async () => ({ dom: {} }),
    pick: async (id, u, p) => ({ element: p }),
    element: async (id, u, path) => ({ element: { path } }),
    css: async () => ({ rules: 1 }),
    viewport: async () => ({}),
    info: async () => ({}),
    screenshot: async () => ({}),
    close: async () => {},
    closeAll: async () => {},
  }
  const app = createApp({ verify, inspector: fake })
  const id = 'a'.repeat(32)
  const auth = (r) => r.set('Authorization', 'Bearer a')

  it('requires authentication on every route', async () => {
    expect((await request(app).post('/api/inspector/sessions').send({})).status).toBe(401)
    expect((await request(app).get(`/api/inspector/sessions/${id}/dom`)).status).toBe(401)
    expect((await request(app).delete(`/api/inspector/sessions/${id}`)).status).toBe(401)
  })

  it('validates bodies and ids', async () => {
    const good = { url: 'https://example.com', engine: 'chromium', viewport: { width: 800, height: 600 } }
    expect((await auth(request(app).post('/api/inspector/sessions')).send(good)).status).toBe(201)
    expect((await auth(request(app).post('/api/inspector/sessions')).send({ ...good, engine: 'safari' })).status).toBe(400)
    expect((await auth(request(app).post('/api/inspector/sessions')).send({ ...good, viewport: { width: 5, height: 5 } })).status).toBe(400)
    expect((await auth(request(app).get('/api/inspector/sessions/not-an-id/dom'))).status).toBe(404)
    expect((await auth(request(app).post(`/api/inspector/sessions/${id}/pick`)).send({ x: -1, y: 0 })).status).toBe(400)
    expect((await auth(request(app).post(`/api/inspector/sessions/${id}/pick`)).send({ x: 5, y: 9 })).body.element).toEqual({ x: 5, y: 9 })
    expect((await auth(request(app).post(`/api/inspector/sessions/${id}/element`)).send({ path: ['a'] })).status).toBe(400)
    expect((await auth(request(app).post(`/api/inspector/sessions/${id}/element`)).send({ path: [0, 2] })).body.element.path).toEqual([0, 2])
    expect((await auth(request(app).post(`/api/inspector/sessions/${id}/css`)).send({ css: 5 })).status).toBe(400)
    expect((await auth(request(app).delete(`/api/inspector/sessions/${id}`))).status).toBe(204)
  })

  it('refuses dangerous URLs with a clear 422 through the real manager', async () => {
    const real = createApp({ verify })
    const res = await auth(request(real).post('/api/inspector/sessions')).send({ url: 'http://169.254.169.254/', engine: 'chromium', viewport: { width: 800, height: 600 } })
    expect(res.status).toBe(422)
    expect(res.body.code).toBe('ip_blocked')
  })
})
