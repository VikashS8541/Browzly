/**
 * Live integration test against the real Appwrite project. Skipped unless RUN_E2E=1:
 *   RUN_E2E=1 npm test -- tests/e2e
 * It signs in as two throwaway test users (created on first run, credentials kept only in the
 * git-ignored backend/.env.e2e), and proves: backend JWT verification, and that one user can
 * not read or change another user's rows. It never uses the admin API key.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import request from 'supertest'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
process.env.NODE_ENV = 'test'
const env = require('../../src/config/env')
const { createApp } = require('../../src/app')

const run = process.env.RUN_E2E === '1' ? describe : describe.skip
const BASE = env.APPWRITE_ENDPOINT
const PROJECT = env.APPWRITE_PROJECT_ID
const DB = 'browzly'
const CRED_FILE = path.resolve(import.meta.dirname, '../../.env.e2e')

function loadCreds() {
  if (fs.existsSync(CRED_FILE)) return JSON.parse(fs.readFileSync(CRED_FILE, 'utf8'))
  const mk = (n) => ({ email: `browzly-e2e-${n}-${crypto.randomBytes(4).toString('hex')}@example.com`, password: crypto.randomBytes(12).toString('base64url') + 'aA1' })
  const creds = { a: mk('a'), b: mk('b') }
  fs.writeFileSync(CRED_FILE, JSON.stringify(creds, null, 2))
  return creds
}

async function call(method, url, { cookie, body } = {}) {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Appwrite-Project': PROJECT,
      Origin: 'http://localhost',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json, headers: res.headers }
}

async function signIn({ email, password }, name) {
  let res = await call('POST', '/account/sessions/email', { body: { email, password } })
  if (res.status === 401) {
    const created = await call('POST', '/account', { body: { userId: 'unique()', email, password, name } })
    expect([201, 409]).toContain(created.status)
    res = await call('POST', '/account/sessions/email', { body: { email, password } })
  }
  expect(res.status).toBe(201)
  const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => c.startsWith('a_session_')).join('; ')
  expect(cookie).not.toBe('')
  const me = await call('GET', '/account', { cookie })
  const jwt = (await call('POST', '/account/jwts', { cookie })).json.jwt
  return { cookie, id: me.json.$id, jwt }
}

run('Appwrite live: auth + data isolation', () => {
  let A, B, rowId
  const app = createApp()

  beforeAll(async () => {
    const creds = loadCreds()
    A = await signIn(creds.a, 'E2E A')
    B = await signIn(creds.b, 'E2E B')
  }, 60_000)

  afterAll(async () => {
    if (rowId && A) await call('DELETE', `/tablesdb/${DB}/tables/projects/rows/${rowId}`, { cookie: A.cookie })
  })

  it('creates two distinct users', () => {
    expect(A.id).toBeTruthy()
    expect(B.id).toBeTruthy()
    expect(A.id).not.toBe(B.id)
  })

  it('backend verifies each real JWT and returns the right user', async () => {
    const ra = await request(app).get('/api/me').set('Authorization', `Bearer ${A.jwt}`)
    const rb = await request(app).get('/api/me').set('Authorization', `Bearer ${B.jwt}`)
    expect(ra.status).toBe(200)
    expect(ra.body.user.id).toBe(A.id)
    expect(rb.body.user.id).toBe(B.id)
  })

  it('backend rejects a missing, malformed or tampered token', async () => {
    expect((await request(app).get('/api/me')).status).toBe(401)
    expect((await request(app).get('/api/me').set('Authorization', 'Bearer not-a-jwt')).status).toBe(401)
    const tampered = A.jwt.slice(0, -4) + (A.jwt.endsWith('AAAA') ? 'BBBB' : 'AAAA')
    expect((await request(app).get('/api/me').set('Authorization', `Bearer ${tampered}`)).status).toBe(401)
  })

  it('user A can create an owner-only row', async () => {
    const perms = [`read("user:${A.id}")`, `update("user:${A.id}")`, `delete("user:${A.id}")`]
    const res = await call('POST', `/tablesdb/${DB}/tables/projects/rows`, {
      cookie: A.cookie,
      body: { rowId: 'unique()', data: { userId: A.id, name: 'isolation-test' }, permissions: perms },
    })
    expect(res.status).toBe(201)
    rowId = res.json.$id
    const read = await call('GET', `/tablesdb/${DB}/tables/projects/rows/${rowId}`, { cookie: A.cookie })
    expect(read.status).toBe(200)
  })

  it("user B cannot read, list, update or delete user A's row", async () => {
    const url = `/tablesdb/${DB}/tables/projects/rows/${rowId}`
    expect([401, 404]).toContain((await call('GET', url, { cookie: B.cookie })).status)

    const list = await call('GET', `/tablesdb/${DB}/tables/projects/rows`, { cookie: B.cookie })
    expect(list.status).toBe(200)
    expect(list.json.rows.map((r) => r.$id)).not.toContain(rowId)

    expect([401, 404]).toContain((await call('PATCH', url, { cookie: B.cookie, body: { data: { name: 'hijacked' } } })).status)
    expect([401, 404]).toContain((await call('DELETE', url, { cookie: B.cookie })).status)

    const still = await call('GET', url, { cookie: A.cookie })
    expect(still.json.name).toBe('isolation-test')
  })

  it('an anonymous caller cannot read user data', async () => {
    const res = await call('GET', `/tablesdb/${DB}/tables/projects/rows/${rowId}`)
    expect([401, 404]).toContain(res.status)
  })

  it('the files bucket is closed to other users', async () => {
    const res = await call('GET', '/storage/buckets/files/files', { cookie: B.cookie })
    expect(res.status).toBe(200)
    expect(res.json.files).toEqual([])
  })
})
