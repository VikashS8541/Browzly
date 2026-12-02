export const TYPE_BUCKETS = [
  ['all', 'All'],
  ['document', 'Document'],
  ['stylesheet', 'CSS'],
  ['script', 'JS'],
  ['image', 'Images'],
  ['font', 'Fonts'],
  ['fetch', 'Fetch/XHR'],
  ['media', 'Media'],
  ['other', 'Other'],
]

export const STATUS_FILTERS = [
  ['all', 'All statuses'],
  ['2xx', '2xx success'],
  ['3xx', '3xx redirect'],
  ['4xx', '4xx client error'],
  ['5xx', '5xx server error'],
  ['failed', 'Failed (no response)'],
  ['blocked', 'Blocked by Browzly'],
]

export function typeBucket(type) {
  if (['document', 'stylesheet', 'script', 'image', 'font', 'media'].includes(type)) return type
  if (type === 'fetch' || type === 'xhr') return 'fetch'
  return 'other'
}

export function statusClass(n) {
  if (n.blocked) return 'blocked'
  if (n.error || n.status == null) return 'failed'
  return `${Math.floor(n.status / 100)}xx`
}

export function filterRequests(entries, { type = 'all', status = 'all', text = '' }) {
  const q = text.trim().toLowerCase()
  return entries.filter((n) => {
    if (type !== 'all' && typeBucket(n.type) !== type) return false
    if (status !== 'all' && statusClass(n) !== status) return false
    return !q || n.url.toLowerCase().includes(q) || (n.mimeType ?? '').toLowerCase().includes(q)
  })
}

const KEYS = {
  start: (n) => n.startMs,
  time: (n) => n.durationMs ?? 0,
  size: (n) => n.size ?? -1,
  status: (n) => n.status ?? 999,
  name: (n) => n.url,
  type: (n) => n.type,
}

export function sortRequests(entries, key = 'start', dir = 'asc') {
  const get = KEYS[key] ?? KEYS.start
  const sign = dir === 'desc' ? -1 : 1
  return [...entries].sort((a, b) => {
    const x = get(a)
    const y = get(b)
    return (x < y ? -1 : x > y ? 1 : 0) * sign || a.id - b.id
  })
}

export function formatBytes(n) {
  if (n == null) return '—'
  if (n < 1024) return `${n} B`
  if (n < 1048576) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} kB`
  return `${(n / 1048576).toFixed(1)} MB`
}

export const formatMs = (n) => (n == null ? '—' : n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`)

/** Display name: last path segment (or host for the root), with the host kept for context. */
export function requestName(url) {
  try {
    const u = new URL(url)
    const last = u.pathname.split('/').filter(Boolean).pop()
    return { name: last || u.host, host: u.host, path: u.pathname + (u.search ? '?…' : '') }
  } catch {
    return { name: url, host: '', path: url }
  }
}
