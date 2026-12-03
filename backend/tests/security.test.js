import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createRequire } from 'module'
import { spawnSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { createApp } = require('../src/app')
const here = path.dirname(fileURLToPath(import.meta.url))

const verify = async (token) => {
  if (token === 'good') return { id: 'u1', email: 'a@example.com', name: 'A' }
  const e = new Error('Invalid or expired session')
  e.status = 401
  throw e
}

// Every route the API exposes, by mount. Health is the only public one.
const PROTECTED = [
  ['get', '/api/me'],
  ['get', '/api/sessions/engines'],
  ['post', '/api/sessions/validate-url'],
  ['post', '/api/sessions/run'],
  ['post', '/api/inspector/sessions'],
  ['get', '/api/inspector/sessions/abc'],
  ['post', '/api/inspector/sessions/abc/css'],
  ['delete', '/api/inspector/sessions/abc'],
  ['get', '/api/responsive/profiles'],
  ['post', '/api/responsive/run'],
  ['post', '/api/audit/run'],
  ['post', '/api/jobs'],
  ['get', '/api/jobs'],
  ['get', '/api/jobs/abc'],
  ['get', '/api/jobs/abc/result'],
  ['post', '/api/jobs/abc/cancel'],
  ['get', '/api/runners'],
  ['post', '/api/reports/pdf'],
  ['post', '/api/visual/compare'],
]

describe('every API route except health requires a valid session', () => {
  const app = createApp({ verify })

  for (const [method, url] of PROTECTED) {
    it(`${method.toUpperCase()} ${url}: 401 without a token, with a bad token and with a non-Bearer scheme`, async () => {
      expect((await request(app)[method](url)).status).toBe(401)
      expect((await request(app)[method](url).set('Authorization', 'Bearer nope')).status).toBe(401)
      expect((await request(app)[method](url).set('Authorization', 'Basic Zm9vOmJhcg==')).status).toBe(401)
    })
  }

  it('health is the only public route and exposes no secrets', async () => {
    const res = await request(app).get('/api/health')
    expect(res.status).toBe(200)
    expect(JSON.stringify(res.body)).not.toMatch(/key|secret|token|appwrite/i)
  })

  it('app.js mounts every router behind requireAuth (static check)', () => {
    const src = fs.readFileSync(path.join(here, '../src/app.js'), 'utf8')
    const mounts = [...src.matchAll(/app\.use\('(\/api\/[a-z]+)'\s*,([^\n]*)/g)].map((m) => [m[1], m[2]])
    expect(mounts.length).toBeGreaterThanOrEqual(9)
    for (const [mount, rest] of mounts) {
      if (mount === '/api/health') continue
      expect(rest, mount).toContain('requireAuth')
    }
  })

  it('routes added later that are not in the list above are caught: files in routes/ all appear', () => {
    const files = fs.readdirSync(path.join(here, '../src/routes')).map((f) => f.replace('.js', '')).filter((f) => f !== 'health')
    const src = fs.readFileSync(path.join(here, '../src/app.js'), 'utf8')
    for (const f of files) expect(src, f).toMatch(new RegExp(`/api/${f}'`))
  })

  it('unknown paths give a JSON 404, not a stack or framework page', async () => {
    const res = await request(app).get('/api/does-not-exist').set('Authorization', 'Bearer good')
    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Not found' })
  })
})

describe('headers, CORS and body limits (test mode)', () => {
  const app = createApp({ verify })

  it('sets helmet headers and hides x-powered-by', async () => {
    const res = await request(app).get('/api/health')
    expect(res.headers['x-powered-by']).toBeUndefined()
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-frame-options']).toBeDefined()
    expect(res.headers['content-security-policy']).toBeDefined()
  })

  it('does not echo an unknown origin in CORS headers', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'https://evil.example')
    expect(res.headers['access-control-allow-origin']).not.toBe('https://evil.example')
    expect(res.headers['access-control-allow-origin']).not.toBe('*')
  })

  it('rejects a JSON body over 1 MB on normal routes (413) before any work', async () => {
    const big = JSON.stringify({ url: 'https://example.com', pad: 'x'.repeat(1_100_000) })
    const res = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer good').set('Content-Type', 'application/json').send(big)
    expect(res.status).toBe(413)
  })

  it('a malformed JSON body is a 400-class error, not a crash', async () => {
    const res = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer good').set('Content-Type', 'application/json').send('{"url":')
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(res.status).toBeLessThan(500)
  })

  it('the 50 MB visual limit does not apply to unauthenticated callers', async () => {
    const res = await request(app).post('/api/visual/compare').set('Content-Type', 'application/json').send('{"a":"' + 'x'.repeat(200_000) + '"}')
    expect(res.status).toBe(401)
  })
})

describe('production mode (child process, NODE_ENV=production)', () => {
  const run = spawnSync(process.execPath, [path.join(here, 'fixtures/prod-probe.cjs')], {
    cwd: path.join(here, '..'),
    encoding: 'utf8',
    timeout: 60000,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://app.example.com',
      ALLOW_PRIVATE_TARGETS: 'true',
      APPWRITE_ENDPOINT: 'https://example.invalid/v1',
      APPWRITE_PROJECT_ID: 'fake',
      APPWRITE_API_KEY: 'fake',
      LOG_LEVEL: 'silent',
    },
  })
  const line = (run.stdout || '').split('\n').find((l) => l.startsWith('PROBE:'))
  const out = line ? JSON.parse(line.slice(6)) : null

  it('starts and answers', () => {
    expect(run.status, run.stderr).toBe(0)
    expect(out).not.toBeNull()
    expect(out.healthStatus).toBe(200)
  })

  it('sends HSTS and the other security headers, and no x-powered-by', () => {
    expect(out.headers['strict-transport-security']).toMatch(/max-age=/)
    expect(out.headers['x-powered-by']).toBeUndefined()
    expect(out.headers['x-content-type-options']).toBe('nosniff')
  })

  it('CORS allows only the configured origin', () => {
    expect(out.allowedOrigin).toBe('https://app.example.com')
    expect(out.evilAllowOrigin).toBeNull()
    expect(out.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('ignores ALLOW_PRIVATE_TARGETS=true: loopback targets are refused on every entry point', () => {
    expect(out.private.status).toBeGreaterThanOrEqual(400)
    expect(out.private.status).toBeLessThan(500)
    expect(JSON.stringify(out.private.body)).toMatch(/private|not allowed|blocked|internal|local/i)
    expect(out.validate.status).toBe(422)
    expect(out.inspector.status).toBeGreaterThanOrEqual(400)
    expect(out.inspector.status).toBeLessThan(500)
  })

  it('does not leak parser or internal details in errors', () => {
    expect(out.badJson.status).toBeGreaterThanOrEqual(400)
    expect(JSON.stringify(out.badJson.body)).not.toMatch(/Unexpected|JSON\.parse|at .*\.js|node_modules/)
  })
})
