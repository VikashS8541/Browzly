export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

/** Centralised JSON fetch against the Browzly backend. */
export async function apiFetch(path, { signal, ...options } = {}) {
  let res
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      signal,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new ApiError('Cannot reach the Browzly backend', 0)
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(body?.error || `Request failed (${res.status})`, res.status)
  return body
}
