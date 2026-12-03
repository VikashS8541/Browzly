// Run by security.test.js in a child process with NODE_ENV=production.
// Builds the app with a fake verifier and prints what a production server does.
const request = require('supertest')
const { createApp } = require('../../src/app')

const app = createApp({ verify: async () => ({ id: 'u1', email: 'a@example.com', name: 'A' }) })
;(async () => {
  const out = {}
  const health = await request(app).get('/api/health').set('Origin', 'https://evil.example')
  out.headers = health.headers
  out.healthStatus = health.status
  const ok = await request(app).get('/api/health').set('Origin', 'https://app.example.com')
  out.allowedOrigin = ok.headers['access-control-allow-origin'] || null
  const pre = await request(app).options('/api/me').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET')
  out.evilAllowOrigin = pre.headers['access-control-allow-origin'] || null
  // ALLOW_PRIVATE_TARGETS=true is set in the environment; production must ignore it.
  const priv = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer x').send({ url: 'http://127.0.0.1:4000/', engines: ['chromium'], viewport: { width: 1280, height: 800 } })
  out.private = { status: priv.status, body: priv.body }
  const val = await request(app).post('/api/sessions/validate-url').set('Authorization', 'Bearer x').send({ url: 'http://127.0.0.1:4000/' })
  out.validate = { status: val.status, body: val.body }
  const insp = await request(app).post('/api/inspector/sessions').set('Authorization', 'Bearer x').send({ url: 'http://127.0.0.1:4000/', engine: 'chromium' })
  out.inspector = { status: insp.status }
  // A malformed JSON body must not leak parser details.
  const bad = await request(app).post('/api/sessions/run').set('Authorization', 'Bearer x').set('Content-Type', 'application/json').send('{"url":')
  out.badJson = { status: bad.status, body: bad.body }
  console.log('PROBE:' + JSON.stringify(out))
  process.exit(0)
})().catch((e) => { console.error(e); process.exit(2) })
