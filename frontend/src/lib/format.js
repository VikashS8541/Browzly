const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const relFmt = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

export const formatDateTime = (iso) => (iso ? dateFmt.format(new Date(iso)) : '—')

const UNITS = [
  ['year', 31_536_000], ['month', 2_592_000], ['day', 86_400], ['hour', 3600], ['minute', 60],
]

/** "3 days ago" style text; falls back to seconds for very recent times. */
export function relativeTime(iso, now = Date.now()) {
  if (!iso) return '—'
  const diff = Math.round((new Date(iso).getTime() - now) / 1000)
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diff) >= secs) return relFmt.format(Math.round(diff / secs), unit)
  }
  return relFmt.format(diff, 'second')
}

/** Parse a user-entered website URL. Returns the normalised href, or null if it is not http(s). */
export function normalizeHttpUrl(value) {
  try {
    const u = new URL(String(value).trim())
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

export function safeJson(text, fallback = null) {
  if (!text) return fallback
  try {
    return JSON.parse(text)
  } catch {
    return fallback
  }
}
