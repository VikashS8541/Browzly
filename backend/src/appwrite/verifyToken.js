const crypto = require('crypto')
const { Client, Account } = require('node-appwrite')
const env = require('../config/env')

const CACHE_TTL_MS = 60_000
const cache = new Map() // sha256(jwt) -> { user, expires }

const fingerprint = (jwt) => crypto.createHash('sha256').update(jwt).digest('hex')

/**
 * Validate an Appwrite JWT by asking Appwrite who it belongs to. Uses the user's own
 * short-lived token, never the API key. Results are cached briefly to avoid a round trip per request.
 * Resolves to { id, email, name } or throws an error with `status` 401.
 */
async function verifyToken(jwt) {
  if (!env.APPWRITE_ENDPOINT || !env.APPWRITE_PROJECT_ID) {
    const e = new Error('Authentication service not configured')
    e.status = 503
    throw e
  }
  const key = fingerprint(jwt)
  const hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return hit.user

  const client = new Client().setEndpoint(env.APPWRITE_ENDPOINT).setProject(env.APPWRITE_PROJECT_ID).setJWT(jwt)
  try {
    const u = await new Account(client).get()
    const user = { id: u.$id, email: u.email, name: u.name }
    cache.set(key, { user, expires: Date.now() + CACHE_TTL_MS })
    if (cache.size > 1000) cache.delete(cache.keys().next().value)
    return user
  } catch (err) {
    const e = new Error('Invalid or expired session')
    // Appwrite 401 = bad token. Anything else is an upstream problem, not the caller's fault.
    e.status = err.code === 401 ? 401 : 503
    if (e.status === 503) e.message = 'Authentication service unavailable'
    throw e
  }
}

module.exports = { verifyToken }
