import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const { createApp } = require('../src/app')
const { createRequireAuth } = require('../src/middleware/requireAuth')
const { createRateLimit } = require('../src/middleware/rateLimit')
const express = require('express')

const user = { id: 'u1', email: 'a@example.com', name: 'A' }
const verify = vi.fn(async (token) => {
  if (token === 'good') return user
  const e = new Error('Invalid or expired session')
  e.status = 401
  throw e
})

describe('GET /api/me', () => {
  const app = createApp({ verify })

  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/me')
    expect(res.status).toBe(401)
  })

  it('rejects non-Bearer schemes', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Basic abc')
    expect(res.status).toBe(401)
  })

  it('rejects an invalid token', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer bad')
    expect(res.status).toBe(401)
    expect(res.body.error).toMatch(/expired/)
  })

  it('returns the verified user for a valid token', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer good')
    expect(res.status).toBe(200)
    expect(res.body.user).toEqual(user)
  })

  it('does not leak the token or key in error bodies', async () => {
    const res = await request(app).get('/api/me').set('Authorization', 'Bearer bad')
    expect(JSON.stringify(res.body)).not.toContain('bad')
  })
})

describe('requireAuth upstream failures', () => {
  it('surfaces 503 when the auth service is down, not 401', async () => {
    const down = createRequireAuth(async () => {
      const e = new Error('Authentication service unavailable')
      e.status = 503
      throw e
    })
    const app = express().get('/x', down, (_q, r) => r.json({}))
    expect((await request(app).get('/x').set('Authorization', 'Bearer t')).status).toBe(503)
  })
})

describe('rate limiting', () => {
  it('returns 429 with Retry-After once the budget is spent', async () => {
    const app = express().use(createRateLimit({ points: 2, durationSec: 60 })).get('/x', (_q, r) => r.json({}))
    await request(app).get('/x')
    await request(app).get('/x')
    const res = await request(app).get('/x')
    expect(res.status).toBe(429)
    expect(res.headers['retry-after']).toBeDefined()
  })
})
