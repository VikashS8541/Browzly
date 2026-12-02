import { formatBytes } from '../diagnostics/networkView'

export const IMPACTS = ['critical', 'serious', 'moderate', 'minor']
export const IMPACT_TONE = { critical: 'danger', serious: 'danger', moderate: 'warning', minor: 'info' }

export function filterViolations(violations, { impact = 'all', text = '' }) {
  const q = text.trim().toLowerCase()
  return violations.filter((v) => {
    if (impact !== 'all' && v.impact !== impact) return false
    return !q || `${v.help} ${v.id} ${v.description}`.toLowerCase().includes(q)
  })
}

/** Readable tags such as "WCAG 2.1 AA" or "Best practice" from axe's tag list. */
export function tagLabels(tags = []) {
  const out = []
  for (const t of tags) {
    const m = /^wcag(\d)(\d)?(\d)?(a{1,3})$/.exec(t)
    if (m && m[2]) out.push(`WCAG ${m[1]}.${m[2]} ${m[4].toUpperCase()}`)
    else if (m) out.push(`WCAG ${m[1]} ${m[4].toUpperCase()}`)
    else if (t === 'best-practice') out.push('Best practice')
  }
  return [...new Set(out)]
}

export const METRICS = [
  { key: 'ttfb', label: 'Time to first byte', hint: 'How long the server took to start answering.', fmt: 'ms' },
  { key: 'fcp', label: 'First Contentful Paint', hint: 'When the first text or image appeared.', fmt: 'ms' },
  { key: 'lcp', label: 'Largest Contentful Paint', hint: 'When the main content finished appearing.', fmt: 'ms' },
  { key: 'cls', label: 'Cumulative Layout Shift', hint: 'How much the layout jumped around.', fmt: 'cls' },
  { key: 'tbt', label: 'Total Blocking Time (estimate)', hint: 'Time the main thread was blocked by long tasks after first paint.', fmt: 'ms' },
]

export const RATING_TONE = { good: 'success', 'needs-improvement': 'warning', poor: 'danger' }
export const RATING_LABEL = { good: 'Good', 'needs-improvement': 'Needs improvement', poor: 'Poor' }

export function formatMetric(fmt, value) {
  if (value == null) return '—'
  if (fmt === 'cls') return value.toFixed(3)
  return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`
}

/** Resource types sorted by size, each with its share of the total. */
export function typeRows(byType) {
  const rows = Object.entries(byType ?? {}).map(([type, v]) => ({ type, ...v }))
  const total = rows.reduce((a, r) => a + r.bytes, 0)
  return rows.sort((a, b) => b.bytes - a.bytes || b.count - a.count).map((r) => ({ ...r, share: total ? r.bytes / total : 0, label: formatBytes(r.bytes) }))
}
