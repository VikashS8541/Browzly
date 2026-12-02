/**
 * Pure helpers that turn raw accessibility and performance measurements into findings.
 * Everything comes from what the browser measured; thresholds are the published Core Web Vitals / Lighthouse values.
 */

const IMPACT_TO_SEVERITY = { critical: 'critical', serious: 'error', moderate: 'warning', minor: 'info' }
const MAX_RULES = 100
const MAX_NODES = 10
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/** Reduce a raw axe-core result to a bounded, serialisable shape. */
function reduceAxe(raw) {
  const violations = (raw.violations ?? []).slice(0, MAX_RULES).map((v) => ({
    id: v.id,
    impact: v.impact || 'minor',
    help: clip(v.help, 200),
    description: clip(v.description, 300),
    helpUrl: /^https:\/\/dequeuniversity\.com\//.test(v.helpUrl || '') ? v.helpUrl : null,
    tags: (v.tags ?? []).filter((t) => /^(wcag|best-practice|cat\.)/.test(t)).slice(0, 8),
    count: v.nodes.length,
    nodes: v.nodes.slice(0, MAX_NODES).map((n) => ({
      target: (n.target ?? []).map((t) => (Array.isArray(t) ? t.join(' ') : String(t))).join(' > ').slice(0, 300),
      html: clip(n.html, 300),
      summary: clip(n.failureSummary, 500),
    })),
  }))
  const incomplete = (raw.incomplete ?? []).slice(0, MAX_RULES).map((v) => ({ id: v.id, impact: v.impact || null, help: clip(v.help, 200), count: v.nodes.length }))
  return {
    version: raw.testEngine?.version ?? null,
    violations,
    incomplete,
    passes: (raw.passes ?? []).length,
    inapplicable: (raw.inapplicable ?? []).length,
    totals: {
      rules: violations.length,
      elements: violations.reduce((a, v) => a + v.count, 0),
      byImpact: violations.reduce((a, v) => ({ ...a, [v.impact]: (a[v.impact] || 0) + 1 }), {}),
    },
  }
}

function deriveAccessibilityIssues(axe) {
  return axe.violations.map((v) => ({
    category: 'accessibility',
    severity: IMPACT_TO_SEVERITY[v.impact] || 'info',
    title: `${v.help} (${v.id}): ${v.count} element${v.count === 1 ? '' : 's'}`,
    count: v.count,
    details: { kind: 'axe', ruleId: v.id, impact: v.impact, helpUrl: v.helpUrl, tags: v.tags, nodes: v.nodes.slice(0, 5) },
  }))
}

// [good upper bound, poor lower bound, unit label]
const THRESHOLDS = {
  ttfb: { good: 800, poor: 1800, label: 'Time to first byte', unit: 'ms' },
  fcp: { good: 1800, poor: 3000, label: 'First Contentful Paint', unit: 'ms' },
  lcp: { good: 2500, poor: 4000, label: 'Largest Contentful Paint', unit: 'ms' },
  cls: { good: 0.1, poor: 0.25, label: 'Cumulative Layout Shift', unit: '' },
  tbt: { good: 200, poor: 600, label: 'Total Blocking Time (estimate)', unit: 'ms' },
}

function rate(metric, value) {
  const t = THRESHOLDS[metric]
  if (value == null || !t) return null
  return value <= t.good ? 'good' : value <= t.poor ? 'needs-improvement' : 'poor'
}

const WEIGHT_WARN = 3 * 1024 * 1024
const DOM_WARN = 1500

function derivePerformanceIssues(perf, totals) {
  const issues = []
  for (const key of Object.keys(THRESHOLDS)) {
    const value = perf.metrics[key]
    const r = rate(key, value)
    if (r === 'good' || r === null) continue
    const t = THRESHOLDS[key]
    const shown = key === 'cls' ? value.toFixed(3) : `${Math.round(value)} ${t.unit}`
    issues.push({
      category: 'performance',
      severity: r === 'poor' ? 'error' : 'warning',
      count: 1,
      title: `${t.label} is ${shown} (${r === 'poor' ? 'poor' : 'needs improvement'}; good is up to ${key === 'cls' ? t.good : `${t.good} ${t.unit}`})`,
      details: { kind: 'metric', metric: key, value, rating: r },
    })
  }
  if (totals && totals.bytes > WEIGHT_WARN) {
    issues.push({
      category: 'performance', severity: 'warning', count: 1,
      title: `Page weight is ${(totals.bytes / 1048576).toFixed(1)} MB across ${totals.requests} requests`,
      details: { kind: 'weight', bytes: totals.bytes, requests: totals.requests },
    })
  }
  if (perf.dom && perf.dom.nodes > DOM_WARN) {
    issues.push({
      category: 'performance', severity: 'warning', count: 1,
      title: `Large DOM: ${perf.dom.nodes} elements (over ${DOM_WARN})`,
      details: { kind: 'dom', nodes: perf.dom.nodes },
    })
  }
  const order = { critical: 0, error: 1, warning: 2, info: 3 }
  return issues.sort((a, b) => order[a.severity] - order[b.severity])
}

module.exports = { reduceAxe, deriveAccessibilityIssues, derivePerformanceIssues, rate, THRESHOLDS, IMPACT_TO_SEVERITY }
