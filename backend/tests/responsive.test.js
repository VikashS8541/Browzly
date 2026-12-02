import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import http from 'node:http'
import request from 'supertest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { PNG } = require('pngjs')
const { createApp } = require('../src/app')
const { runResponsive } = require('../src/browser/responsive')
const { closeAllBrowsers } = require('../src/browser/engines')
const { compareImages } = require('../src/visual/compare')
const { deriveLayoutIssues } = require('../src/browser/layoutChecks')
const { PROFILES } = require('../src/browser/devices')

const verify = async (t) => {
  if (t === 'a') return { id: 'a', email: 'a@x.test', name: 'A' }
  throw Object.assign(new Error('bad'), { status: 401 })
}
const pub = async () => [{ address: '93.184.216.34', family: 4 }]

const png = (w, h, fill, paint) => {
  const img = new PNG({ width: w, height: h })
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const o = (y * w + x) * 4
      const c = paint?.(x, y) || fill
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255
    }
  }
  return PNG.sync.write(img).toString('base64')
}
const WHITE = [255, 255, 255]

describe('compareImages', () => {
  it('reports identical images as 0% with no regions', () => {
    const a = png(100, 80, WHITE)
    const r = compareImages(a, a)
    expect(r).toMatchObject({ diffPixels: 0, diffPercent: 0, regions: [], sizeMismatch: null, width: 100, height: 80 })
    expect(r.diff.mime).toBe('image/png')
  })

  it('finds a changed block, its percentage and its region', () => {
    const a = png(200, 200, WHITE)
    const b = png(200, 200, WHITE, (x, y) => (x >= 64 && x < 96 && y >= 32 && y < 64 ? [0, 0, 0] : null))
    const r = compareImages(a, b)
    expect(r.diffPixels).toBe(32 * 32)
    expect(r.diffPercent).toBeCloseTo((1024 / 40000) * 100, 2)
    expect(r.regions).toHaveLength(1)
    expect(r.regions[0]).toMatchObject({ x: 64, y: 32, width: 32, height: 32 })
    const decoded = PNG.sync.read(Buffer.from(r.diff.base64, 'base64'))
    expect(decoded.width).toBe(200)
  })

  it('honours the colour threshold', () => {
    const a = png(50, 50, [200, 200, 200])
    const b = png(50, 50, [205, 205, 205])
    expect(compareImages(a, b, { threshold: 0.1 }).diffPixels).toBe(0)
    expect(compareImages(a, b, { threshold: 0 }).diffPixels).toBe(2500)
  })

  it('counts area that only exists in one image as changed (a taller page is never "identical")', () => {
    const a = png(100, 100, WHITE)
    const b = png(100, 150, WHITE)
    const r = compareImages(a, b)
    expect(r.sizeMismatch).toEqual({ a: { width: 100, height: 100 }, b: { width: 100, height: 150 } })
    expect(r.diffPixels).toBe(100 * 50)
    expect(r.height).toBe(150)
    expect(r.regions[0]).toMatchObject({ y: 96 }) // 32px cell containing the boundary
  })

  it('rejects things that are not PNGs, bad base64 and oversized dimensions', () => {
    const ok = png(10, 10, WHITE)
    expect(() => compareImages('hello world!!!', ok)).toThrow(/not a PNG|not valid/)
    expect(() => compareImages(Buffer.from('x'.repeat(100)).toString('base64'), ok)).toThrow(/not a PNG/)
    // a valid signature + header claiming 60000 x 60000 must be refused before any allocation
    const header = Buffer.alloc(40)
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(header)
    header.writeUInt32BE(60000, 16)
    header.writeUInt32BE(60000, 20)
    expect(() => compareImages(header.toString('base64'), ok)).toThrow(/too large/)
  })
})

describe('deriveLayoutIssues (pure)', () => {
  const probe = (over) => ({ viewportWidth: 390, scrollWidth: 390, viewportMeta: 'width=device-width', overflow: [], smallTargets: { count: 0, sample: [] }, smallText: { count: 0, sample: [] }, ...over })
  it('reports nothing for a clean layout', () => {
    expect(deriveLayoutIssues(probe(), '390 x 844')).toEqual([])
  })
  it('reports overflow as an error and the rest as warnings or info', () => {
    const out = deriveLayoutIssues(probe({ scrollWidth: 700, viewportMeta: null, smallTargets: { count: 3, sample: [] }, smallText: { count: 2, sample: [] } }), '390 x 844')
    expect(out.map((i) => i.severity)).toEqual(['error', 'warning', 'warning', 'info'])
    expect(out.every((i) => i.category === 'css')).toBe(true)
    expect(out[0].title).toContain('700px wide in a 390px viewport')
  })
  it('does not ask for a viewport meta on wide desktop viewports', () => {
    expect(deriveLayoutIssues(probe({ viewportWidth: 1280, scrollWidth: 1280, viewportMeta: null }), '1280 x 720')).toEqual([])
  })
})

const GOOD = '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Good</title><style>body{margin:0;font:16px sans-serif}.box{max-width:100%}</style><h1>Hello</h1><p class="box">Responsive page</p>'
const BAD = `<!doctype html><title>Bad</title><style>body{margin:0;font:16px sans-serif}.wide{width:900px;height:40px;background:#c00}.tiny{font-size:9px}button{width:16px;height:16px;padding:0}</style>
<div class="wide">too wide</div><p class="tiny">tiny text here</p><button>x</button>`

let server
let base
beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(req.url.startsWith('/bad') ? BAD : GOOD)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})
afterAll(async () => {
  server.closeAllConnections?.()
  server.close()
  await closeAllBrowsers()
})

const vps = [
  { id: 'phone', label: '390 x 844', width: 390, height: 844 },
  { id: 'desk', label: '1280 x 720', width: 1280, height: 720 },
]

describe('real responsive capture', () => {
  it.each(['chromium', 'firefox', 'webkit'])('%s: measures real layout problems and returns a screenshot per viewport', async (engine) => {
    const out = await runResponsive({ url: base + '/bad', engines: [engine], viewports: vps, allowPrivate: true })
    const [phone, desk] = out.results[0].viewports
    expect(phone.ok).toBe(true)
    expect(phone.screenshot.mime).toBe('image/jpeg')
    expect(Buffer.from(phone.screenshot.base64, 'base64').subarray(0, 2).toString('hex')).toBe('ffd8')
    expect(phone.layout.scrollWidth).toBeGreaterThan(390)
    expect(phone.layout.overflow[0].selector).toContain('div.wide')
    const titles = phone.issues.map((i) => i.title)
    expect(titles.some((t) => t.startsWith('Horizontal scroll at 390 x 844'))).toBe(true)
    expect(titles.some((t) => t.startsWith('No viewport meta tag'))).toBe(true)
    expect(titles.some((t) => /tap target/.test(t))).toBe(true)
    expect(titles.some((t) => /below 12px/.test(t))).toBe(true)
    // the same page at 1280 does not overflow
    expect(desk.issues.some((i) => i.title.startsWith('Horizontal scroll'))).toBe(false)
  }, 120000)

  it('a responsive page is clean at phone size', async () => {
    const out = await runResponsive({ url: base + '/good', engines: ['chromium'], viewports: [vps[0]], allowPrivate: true })
    const v = out.results[0].viewports[0]
    expect(v.ok).toBe(true)
    expect(v.issues).toEqual([])
  }, 60000)

  it('applies a device profile (pixel ratio and user agent) and says what it emulated', async () => {
    const p = PROFILES.find((x) => x.id === 'iphone-13')
    const out = await runResponsive({ url: base + '/good', engines: ['chromium', 'firefox'], viewports: [{ id: 'd', label: p.label, width: p.width, height: p.height, profileId: p.id }], allowPrivate: true })
    const [chromium, firefox] = out.results.map((r) => r.viewports[0])
    expect(chromium.ok && firefox.ok).toBe(true)
    expect(chromium.profileId).toBe('iphone-13')
    expect(firefox.notes.join(' ')).toMatch(/no mobile emulation/)
    expect(chromium.notes).toEqual([])
  }, 90000)

  it('reports a per-viewport failure without losing the others', async () => {
    const dead = http.createServer().listen(0, '127.0.0.1')
    await new Promise((r) => dead.once('listening', r))
    const port = dead.address().port
    dead.close()
    const out = await runResponsive({ url: `http://127.0.0.1:${port}/`, engines: ['chromium'], viewports: vps, allowPrivate: true })
    expect(out.results[0].viewports.every((v) => !v.ok && v.error.code === 'connection_refused')).toBe(true)
  }, 60000)

  it('refuses private targets by default', async () => {
    const out = await runResponsive({ url: base + '/good', engines: ['chromium'], viewports: [vps[0]], allowPrivate: false })
    expect(out.results[0].viewports[0]).toMatchObject({ ok: false })
  }, 30000)
})

describe('/api/responsive and /api/visual routes', () => {
  const body = { url: 'https://example.com', engines: ['chromium'], viewports: [{ id: 'a', width: 390, height: 844 }] }
  const auth = (r) => r.set('Authorization', 'Bearer a')

  it('require authentication', async () => {
    const app = createApp({ verify })
    expect((await request(app).get('/api/responsive/profiles')).status).toBe(401)
    expect((await request(app).post('/api/responsive/run').send(body)).status).toBe(401)
    expect((await request(app).post('/api/visual/compare').send({})).status).toBe(401)
  })

  it('lists device profiles without exposing user agent strings', async () => {
    const app = createApp({ verify })
    const res = await auth(request(app).get('/api/responsive/profiles'))
    expect(res.status).toBe(200)
    expect(res.body.profiles.length).toBeGreaterThanOrEqual(6)
    expect(res.body.profiles[0]).toMatchObject({ id: expect.any(String), width: expect.any(Number), deviceScaleFactor: expect.any(Number) })
    expect(JSON.stringify(res.body)).not.toMatch(/Mozilla/)
  })

  it('validates the run request and refuses private URLs before launching anything', async () => {
    const run = vi.fn()
    const app = createApp({ verify, responsive: { run, lookup: pub } })
    expect((await auth(request(app).post('/api/responsive/run').send({ ...body, viewports: [] }))).status).toBe(400)
    expect((await auth(request(app).post('/api/responsive/run').send({ ...body, viewports: [body.viewports[0], body.viewports[0]] }))).status).toBe(400)
    expect((await auth(request(app).post('/api/responsive/run').send({ ...body, viewports: [{ id: 'x', width: 100, height: 800 }] }))).status).toBe(400)
    expect((await auth(request(app).post('/api/responsive/run').send({ ...body, viewports: [{ id: 'x', width: 390, height: 800, profileId: 'nope' }] }))).status).toBe(400)
    const priv = await auth(request(app).post('/api/responsive/run').send({ ...body, url: 'http://169.254.169.254/' }))
    expect(priv.status).toBe(422)
    expect(run).not.toHaveBeenCalled()
  })

  it('runs through the injected runner and returns its result', async () => {
    const run = vi.fn(async () => ({ url: body.url, results: [] }))
    const app = createApp({ verify, responsive: { run, lookup: pub } })
    const res = await auth(request(app).post('/api/responsive/run').send(body))
    expect(res.status).toBe(200)
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ engines: ['chromium'], allowPrivate: false }))
  })

  it('compares two PNGs over the API, and rejects junk with a clear 4xx', async () => {
    const app = createApp({ verify })
    const a = png(64, 64, WHITE)
    const b = png(64, 64, WHITE, (x, y) => (x < 8 && y < 8 ? [0, 0, 0] : null))
    const res = await auth(request(app).post('/api/visual/compare').send({ a, b, threshold: 0.1 }))
    expect(res.status).toBe(200)
    expect(res.body.diffPixels).toBe(64)
    expect((await auth(request(app).post('/api/visual/compare').send({ a: 'x'.repeat(100), b }))).status).toBe(422)
    expect((await auth(request(app).post('/api/visual/compare').send({ a }))).status).toBe(400)
    expect((await auth(request(app).post('/api/visual/compare').send({ a, b, threshold: 5 }))).status).toBe(400)
  })

  it('still limits ordinary JSON bodies to 1 MB', async () => {
    const app = createApp({ verify })
    const res = await auth(request(app).post('/api/responsive/run').send({ ...body, url: 'x'.repeat(1_200_000) }))
    expect(res.status).toBe(413)
  })
})
