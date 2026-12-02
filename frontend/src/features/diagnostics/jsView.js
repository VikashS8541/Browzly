/**
 * Flatten what each engine observed into one list of JavaScript-side events, then group identical events across
 * engines so a problem that only one browser has stands out.
 */
const LEVEL_OF = { error: 'error', warning: 'warning', warn: 'warning', info: 'info', log: 'log', debug: 'debug' }

export function collectEvents(results) {
  const events = []
  for (const r of results ?? []) {
    const d = r.diagnostics
    if (!d) continue
    for (const e of d.errors) events.push({ engine: r.engine, kind: 'uncaught', level: 'error', text: e.message, stack: e.stack, tMs: e.tMs })
    for (const e of d.rejections) events.push({ engine: r.engine, kind: 'rejection', level: 'error', text: e.message, stack: e.stack, tMs: e.tMs })
    for (const m of d.console.entries) {
      events.push({ engine: r.engine, kind: 'console', level: LEVEL_OF[m.type] ?? 'log', text: m.text, location: m.location, tMs: m.tMs })
    }
  }
  return events
}

const normalize = (text) => String(text).replace(/\d{4,}/g, '#').replace(/\s+/g, ' ').trim()

/** Group by kind + level + text. Each group lists the engines that saw it and how often. */
export function groupEvents(events, engineIds) {
  const groups = new Map()
  for (const e of events) {
    const key = `${e.kind}|${e.level}|${normalize(e.text)}`
    let g = groups.get(key)
    if (!g) {
      g = { key, kind: e.kind, level: e.level, text: e.text, stack: e.stack ?? null, location: e.location ?? null, firstMs: e.tMs, engines: {} }
      groups.set(key, g)
    }
    g.engines[e.engine] = (g.engines[e.engine] || 0) + 1
    g.firstMs = Math.min(g.firstMs ?? e.tMs, e.tMs)
    g.stack ||= e.stack ?? null
    g.location ||= e.location ?? null
  }
  const total = engineIds.length
  return [...groups.values()]
    .map((g) => ({ ...g, count: Object.values(g.engines).reduce((a, b) => a + b, 0), onlyIn: total > 1 && Object.keys(g.engines).length < total ? Object.keys(g.engines) : null }))
    .sort((a, b) => rank(a) - rank(b) || b.count - a.count)
}

const rank = (g) => ({ error: 0, warning: 1, info: 2, log: 3, debug: 4 }[g.level] ?? 5)

export function filterGroups(groups, { level = 'all', kind = 'all', text = '' }) {
  const q = text.trim().toLowerCase()
  return groups.filter((g) => {
    if (kind !== 'all' && g.kind !== kind) return false
    if (level === 'errors' && g.level !== 'error') return false
    if (level === 'warnings' && g.level !== 'warning') return false
    if (level === 'info' && !['info', 'log', 'debug'].includes(g.level)) return false
    return !q || g.text.toLowerCase().includes(q)
  })
}
