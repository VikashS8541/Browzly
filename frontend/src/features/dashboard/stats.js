import { ENGINES } from '../../lib/catalog'
import { safeJson } from '../../lib/format'

/** Number of distinct sites (by hostname) among the given sessions. */
export function distinctSites(sessions) {
  const hosts = new Set()
  for (const s of sessions) {
    try {
      hosts.add(new URL(s.url).hostname)
    } catch {
      /* ignore malformed URLs */
    }
  }
  return hosts.size
}

/** How many sessions used each engine (a session testing several engines counts for each). */
export function browserUsage(sessions) {
  const counts = {}
  for (const s of sessions) for (const b of s.browsers ?? []) counts[b] = (counts[b] || 0) + 1
  const known = ENGINES.map((e) => ({ id: e.id, label: e.label, count: counts[e.id] || 0 }))
  const others = Object.keys(counts)
    .filter((id) => !ENGINES.some((e) => e.id === id))
    .map((id) => ({ id, label: id, count: counts[id] }))
  return [...known, ...others].filter((b) => b.count > 0).sort((a, b) => b.count - a.count)
}

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Sessions per local day for the last `days` days (oldest first), split into completed / failed / other. */
export function dailyTrend(sessions, days = 14, now = new Date()) {
  const buckets = []
  const index = {}
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
    const key = dayKey(d)
    index[key] = buckets.length
    buckets.push({ key, label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), completed: 0, failed: 0, other: 0 })
  }
  for (const s of sessions) {
    const at = index[dayKey(new Date(s.startedAt || s.$createdAt))]
    if (at === undefined) continue
    const field = s.status === 'completed' ? 'completed' : s.status === 'failed' ? 'failed' : 'other'
    buckets[at][field] += 1
  }
  return buckets
}

/** Mean page load time in ms across sessions whose saved summary contains `loadMs`; null if none do. */
export function averageLoadMs(sessions) {
  const values = sessions.map((s) => safeJson(s.summary, {})?.loadMs).filter((v) => Number.isFinite(v))
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
}
