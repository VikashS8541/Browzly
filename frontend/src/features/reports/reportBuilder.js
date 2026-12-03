const SEVERITY_ORDER = { critical: 0, error: 1, warning: 2, info: 3 }
export const MAX_REPORT_FINDINGS = 500

const parse = (text, fallback = {}) => {
  try { return JSON.parse(text) ?? fallback } catch { return fallback }
}
const tally = (rows, key) => rows.reduce((acc, r) => { const k = r[key] || 'all'; acc[k] = (acc[k] || 0) + 1; return acc }, {})

/** One short, human line from a saved finding's JSON details. Only fields Browzly itself stored; nothing is invented. */
export function detailLine(details) {
  const d = details && typeof details === 'object' ? details : {}
  let line
  if (d.kind === 'axe') line = `Rule ${d.ruleId}${d.impact ? ` (${d.impact})` : ''}${d.nodes?.[0]?.target ? `; first element: ${String(d.nodes[0].target).slice(0, 120)}` : ''}`
  else if (d.kind === 'metric') line = `${d.metric} = ${d.value} (${d.rating})`
  else if (d.kind === 'weight') line = `${d.requests} requests, ${(d.bytes / 1048576).toFixed(1)} MB`
  else if (d.kind === 'dom') line = `${d.nodes} DOM elements`
  else if (d.kind === 'overflow') line = `Page is ${d.scrollWidth}px wide in a ${d.viewportWidth}px viewport`
  else line = d.url || d.message || d.source || (typeof d.stack === 'string' ? d.stack.split('\n')[0] : '') || ''
  return String(line).slice(0, 400) || null
}

function notesFor(session, findings) {
  const notes = [
    'This report lists what the automated runs observed when they ran, from findings saved in Browzly. Screenshots and the full network log are not included.',
    'Results can differ between runs, networks and machines.',
  ]
  if ((session.browsers ?? []).includes('webkit')) notes.push('Playwright WebKit is a WebKit build, not Safari; Safari-specific behaviour is not covered.')
  if ((session.browsers ?? []).includes('chromium')) notes.push('Chromium is the Playwright build, not Google Chrome.')
  if ((session.categories ?? []).includes('accessibility')) notes.push('Automated accessibility checks (axe-core) find only part of the possible issues. No violations does not mean the page is accessible.')
  if ((session.categories ?? []).includes('performance')) notes.push('Performance numbers are lab data from a single load on the Browzly server, without network or CPU throttling.')
  if (findings.length > MAX_REPORT_FINDINGS) notes.push(`Only the ${MAX_REPORT_FINDINGS} most severe of ${findings.length} findings are listed.`)
  return notes
}

/** Pure: a saved session and its findings in, a bounded report object out (also the JSON export and the PDF payload). */
export function buildReport({ session, findings, now = new Date() }) {
  const config = parse(session.config)
  const env = parse(session.environment)
  const sorted = [...findings].sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9))
  const listed = sorted.slice(0, MAX_REPORT_FINDINGS)
  const viewport = config.viewport?.width ? `${config.viewport.width} x ${config.viewport.height}` : null
  return {
    title: `Browzly report for ${session.url}`.slice(0, 200),
    generatedAt: now.toISOString(),
    session: {
      url: session.url,
      status: session.status,
      startedAt: session.startedAt ?? null,
      finishedAt: session.finishedAt ?? null,
      browsers: session.browsers ?? [],
      categories: session.categories ?? [],
      viewport,
      kind: config.kind ?? null,
    },
    environment: {
      platform: env.host?.platform ?? null,
      arch: env.host?.arch ?? null,
      ...(Array.isArray(env.engines) && env.engines.length ? { engines: env.engines.map((e) => String(typeof e === 'string' ? e : `${e.label ?? e.id} ${e.version ?? ''}`).trim().slice(0, 120)).slice(0, 10) } : {}),
    },
    summary: {
      total: findings.length,
      bySeverity: tally(findings, 'severity'),
      byCategory: tally(findings, 'category'),
      byBrowser: tally(findings, 'browser'),
    },
    findings: listed.map((f) => ({
      severity: f.severity,
      category: f.category,
      browser: f.browser ?? null,
      title: String(f.title).slice(0, 500),
      count: f.count > 0 ? f.count : 1,
      detail: detailLine(parse(f.details)),
    })),
    notes: notesFor(session, findings),
  }
}

export const reportFileName = (report, ext) => {
  let host = 'report'
  try { host = new URL(report.session.url).hostname } catch { /* keep default */ }
  const safe = host.replace(/[^a-z0-9.-]/gi, '-').slice(0, 60) || 'report'
  return `browzly-${safe}-${report.generatedAt.slice(0, 10)}.${ext}`
}
