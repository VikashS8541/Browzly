/**
 * Turn raw browser observations into findings. Pure functions: everything here is derived from data the browser
 * really reported; nothing is estimated. A finding is { category, severity, title, count, details }.
 */

const SLOW_MS = 3000
const LARGE_BYTES = 1024 * 1024
const MAX_ISSUES = 300

const POLICY_RE = /Content Security Policy|violates the following|CORS|Access-Control-Allow-Origin|cross-origin request|Cross-Origin|blocked by CORS/i
const MIXED_RE = /Mixed Content/i
const RESOURCE_LOAD_RE = /^Failed to load resource/i // duplicates the network log, so not a JavaScript finding

const short = (s, n = 200) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

function hostPath(url) {
  try {
    const u = new URL(url)
    return `${u.host}${u.pathname}`.slice(0, 160)
  } catch {
    return short(url, 160)
  }
}

function deriveIssues({ errors = [], rejections = [], consoleEntries = [], network = [], pageUrl = '' }) {
  const map = new Map()
  const add = (category, severity, title, details) => {
    const key = `${category}|${severity}|${title}`
    const hit = map.get(key)
    if (hit) hit.count += 1
    else map.set(key, { category, severity, title: short(title, 480), count: 1, details })
  }

  for (const e of errors) add('javascript', 'error', `Uncaught ${short(e.message)}`, { kind: 'uncaught', stack: e.stack, tMs: e.tMs })
  for (const r of rejections) add('javascript', 'error', `Unhandled promise rejection: ${short(r.message)}`, { kind: 'rejection', stack: r.stack, tMs: r.tMs })

  for (const m of consoleEntries) {
    if (m.type !== 'error' && m.type !== 'warning') continue
    if (RESOURCE_LOAD_RE.test(m.text)) continue
    if (MIXED_RE.test(m.text)) add('network', m.type === 'error' ? 'error' : 'warning', `Mixed content: ${short(m.text)}`, { kind: 'mixed-content', location: m.location })
    else if (POLICY_RE.test(m.text)) add('network', 'error', `Blocked by browser security policy: ${short(m.text)}`, { kind: 'policy', location: m.location })
    else add('javascript', m.type === 'error' ? 'error' : 'warning', `console.${m.type}: ${short(m.text)}`, { kind: 'console', location: m.location, tMs: m.tMs })
  }

  const httpsPage = /^https:/i.test(pageUrl)
  for (const n of network) {
    const where = hostPath(n.url)
    const info = { kind: 'request', method: n.method, url: n.url, type: n.type, status: n.status ?? null, ms: n.durationMs, size: n.size ?? null }
    if (n.blocked) add('network', 'warning', `Blocked by Browzly: ${where} (${n.blocked})`, { ...info, kind: 'blocked' })
    else if (n.error) add('network', n.isNavigation ? 'critical' : 'error', `Request failed: ${where} (${n.error})`, info)
    else if (n.status >= 500) add('network', n.isNavigation ? 'critical' : 'error', `HTTP ${n.status}: ${where}`, info)
    else if (n.status >= 400) add('network', n.isNavigation ? 'critical' : 'error', `HTTP ${n.status}: ${where}`, info)
    if (httpsPage && !n.isNavigation && /^http:/i.test(n.url) && !n.blocked) add('network', 'warning', `Mixed content: insecure request to ${where}`, { ...info, kind: 'mixed-content' })
    if (!n.error && !n.blocked && n.durationMs > SLOW_MS) add('network', 'warning', `Slow response (${(n.durationMs / 1000).toFixed(1)} s): ${where}`, { ...info, kind: 'slow' })
    if (n.size > LARGE_BYTES) add('network', 'warning', `Large response (${(n.size / 1048576).toFixed(1)} MB): ${where}`, { ...info, kind: 'large' })
  }

  const order = { critical: 0, error: 1, warning: 2, info: 3 }
  return [...map.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.count - a.count).slice(0, MAX_ISSUES)
}

function summarizeNetwork(entries) {
  const byType = {}
  let bytes = 0
  let failed = 0
  let blocked = 0
  let end = 0
  for (const n of entries) {
    byType[n.type] = (byType[n.type] || 0) + 1
    bytes += n.size || 0
    if (n.blocked) blocked += 1
    else if (n.error || n.status >= 400) failed += 1
    end = Math.max(end, (n.startMs || 0) + (n.durationMs || 0))
  }
  return { requests: entries.length, failed, blocked, bytes, finishMs: end, byType }
}

module.exports = { deriveIssues, summarizeNetwork, SLOW_MS, LARGE_BYTES }
