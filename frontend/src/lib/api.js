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

/** Authenticated download of a binary response (for example a PDF). Errors come back as the usual JSON { error }. */
export async function apiDownload(path, { signal, ...options } = {}) {
  let token
  try {
    token = await getJwt()
  } catch {
    onUnauthorized()
    throw new ApiError('Your session has expired', 401)
  }
  let res
  try {
    res = await fetch(`${API_URL}${path}`, { ...options, signal, headers: { 'Content-Type': 'application/json', ...options.headers, Authorization: `Bearer ${token}` } })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new ApiError('Cannot reach the Browzly backend', 0)
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    if (res.status === 401) { clearJwtCache(); onUnauthorized() }
    throw new ApiError(body?.error || `Request failed (${res.status})`, res.status)
  }
  return res.blob()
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
