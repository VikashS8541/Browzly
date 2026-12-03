import { describe, it, expect } from 'vitest'
import request from 'supertest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
process.env.ALLOW_PRIVATE_TARGETS = 'false'
const { createApp } = require('../src/app')

const verify = async () => ({ id: 'u1', email: 'a@example.com', name: 'A' })
// Real guard, real route code; only the browser is replaced so a bypass would show up as a call, not a launch.
const calls = []
const spy = (name) => async () => { calls.push(name); throw new Error('browser must not be reached') }
const makeApp = () => createApp({
  verify,
  sessions: { run: spy('sessions') },
  responsive: { run: spy('responsive') },
  audit: { run: spy('audit') },
  jobs: { runners: { run: spy('job-run'), responsive: spy('job-responsive'), audit: spy('job-audit') } },
})

// Literal addresses need no DNS, so this matrix is deterministic and offline.
const BAD_URLS = [
  'http://127.0.0.1/',
  'http://127.1/',
  'http://2130706433/', // decimal loopback
  'http://0x7f.0.0.1/', // hex loopback
  'http://0177.0.0.1/', // octal loopback
  'http://localhost/',
  'http://localhost./',
  'http://[::1]/',
  'http://[::ffff:127.0.0.1]/',
  'http://0.0.0.0/',
  'http://10.0.0.5/',
  'http://172.16.0.1/',
  'http://192.168.1.1/',
  'http://169.254.169.254/latest/meta-data/', // cloud metadata
  'http://[fd00::1]/',
  'http://[fe80::1]/',
  'file:///etc/passwd',
  'ftp://example.com/',
  'javascript:alert(1)',
  'data:text/html,hi',
  'http://user:pass@127.0.0.1/',
  'http://example.com@127.0.0.1/',
]

// One app (and so one per-IP rate budget) per entry point.
let current
const app = () => current
const view = { width: 1280, height: 800 }
const entries = [
  ['POST /api/sessions/validate-url', (u) => request(app()).post('/api/sessions/validate-url').send({ url: u }), [422]],
  ['POST /api/sessions/run', (u) => request(app()).post('/api/sessions/run').send({ url: u, engines: ['chromium'], viewport: view }), [422]],
  ['POST /api/responsive/run', (u) => request(app()).post('/api/responsive/run').send({ url: u, engines: ['chromium'], viewports: [{ id: 'a', width: 390, height: 800 }] }), [422]],
  ['POST /api/audit/run', (u) => request(app()).post('/api/audit/run').send({ url: u, engines: ['chromium'], viewport: view, checks: ['accessibility'] }), [422]],
  ['POST /api/jobs (run)', (u) => request(app()).post('/api/jobs').send({ type: 'run', params: { url: u, engines: ['chromium'], viewport: view } }), [422]],
  ['POST /api/jobs (responsive)', (u) => request(app()).post('/api/jobs').send({ type: 'responsive', params: { url: u, engines: ['chromium'], viewports: [{ id: 'a', width: 390, height: 800 }] } }), [422]],
  ['POST /api/jobs (audit)', (u) => request(app()).post('/api/jobs').send({ type: 'audit', params: { url: u, engines: ['chromium'], viewport: view, checks: ['accessibility'] } }), [422]],
  ['POST /api/inspector/sessions', (u) => request(app()).post('/api/inspector/sessions').send({ url: u, engine: 'chromium', viewport: view }), [400, 422]],
]

describe('SSRF matrix: every URL entry point refuses private, loopback, metadata and non-http targets', () => {
  for (const [name, send, accepted] of entries) {
    it(name, async () => {
      current = makeApp()
      for (const u of BAD_URLS) {
        const res = await send(u).set('Authorization', 'Bearer t')
        expect(accepted, `${name} ${u} -> ${res.status} ${JSON.stringify(res.body)}`).toContain(res.status)
      }
    })
  }

  it('no runner or browser was reached by any of the hostile URLs', () => {
    expect(calls).toEqual([])
  })
})
