/** Query strings often carry tokens. Stored findings keep the origin and path only. */
export function maskUrl(url) {
  try {
    const u = new URL(url)
    return u.origin + u.pathname + (u.search ? '?…' : '')
  } catch {
    return String(url ?? '').slice(0, 300)
  }
}

/** Hide query strings of any URL inside free text (messages, stacks). */
export const maskText = (text) => String(text ?? '').replace(/(https?:\/\/[^\s)'"<>?#]+)\?[^\s)'"<>#]*/g, '$1?…')

const mask = (v) => (typeof v === 'string' ? maskText(v) : v)

/** Deep-mask the string values of a finding's details object. */
export function maskDetails(details) {
  if (Array.isArray(details)) return details.map(maskDetails)
  if (details && typeof details === 'object') return Object.fromEntries(Object.entries(details).map(([k, v]) => [k, k === 'url' ? maskUrl(v) : maskDetails(v)]))
  return mask(details)
}
