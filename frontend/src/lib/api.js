import { account } from './appwrite'

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

// Appwrite JWTs live 15 minutes; refresh a little early.
const JWT_REFRESH_MS = 10 * 60 * 1000
let cachedJwt = null
let onUnauthorized = () => {}

/** Registered by the auth store so a 401 from the backend signs the user out. */
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn
}
export const clearJwtCache = () => {
  cachedJwt = null
}

export async function getAuthToken() { return getJwt() }

async function getJwt() {
  if (cachedJwt && cachedJwt.expires > Date.now()) return cachedJwt.token
  const { jwt } = await account.createJWT()
  cachedJwt = { token: jwt, expires: Date.now() + JWT_REFRESH_MS }
  return jwt
}

/** Centralised JSON fetch against the Browzly backend. Sends the user's Appwrite JWT unless `auth: false`. */
export async function apiFetch(path, { signal, auth = true, ...options } = {}) {
  const headers = { 'Content-Type': 'application/json', ...options.headers }
  if (auth) {
    try {
      headers.Authorization = `Bearer ${await getJwt()}`
    } catch {
      onUnauthorized()
      throw new ApiError('Your session has expired', 401)
    }
  }
  let res
  try {
    res = await fetch(`${API_URL}${path}`, { ...options, signal, headers })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new ApiError('Cannot reach the Browzly backend', 0)
  }
  const body = await res.json().catch(() => null)
  if (res.status === 401 && auth) {
    clearJwtCache()
    onUnauthorized()
  }
  if (!res.ok) throw new ApiError(body?.error || `Request failed (${res.status})`, res.status)
  return body
}
