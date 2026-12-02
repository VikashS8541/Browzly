import { apiFetch } from '../../lib/api'
import { createRow } from '../../lib/db'

export const fetchEngines = () => apiFetch('/api/sessions/engines')

export const runTest = (payload, signal) =>
  apiFetch('/api/sessions/run', { method: 'POST', body: JSON.stringify(payload), signal })

const countFindings = (d) => ({ javascript: d?.issues?.filter((i) => i.category === 'javascript').length ?? 0, network: d?.issues?.filter((i) => i.category === 'network').length ?? 0 })

/** Average navigation load time across engines that loaded the page; null when none reported one. */
export function averageLoad(results) {
  const v = results.map((r) => r.timing?.loadMs).filter((n) => Number.isFinite(n) && n > 0)
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null
}

/** Persist one run as a test_sessions row so it appears in History and on the Dashboard. */
export function saveSession({ userId, projectId, url, viewport, fullPage, out, startedAt, cancelled }) {
  const results = out?.results ?? []
  const anyOk = results.some((r) => r.ok)
  const status = cancelled ? 'cancelled' : anyOk ? 'completed' : 'failed'
  const summary = {
    loadMs: averageLoad(results),
    engines: Object.fromEntries(
      results.map((r) => [r.engine, r.ok
        ? { ok: true, status: r.status, loadMs: r.timing?.loadMs ?? null, consoleErrors: r.consoleErrors.length, failedRequests: r.failedRequests.length, blocked: r.blockedRequests.length, findings: countFindings(r.diagnostics) }
        : { ok: false, error: r.error?.code }]),
    ),
  }
  const environment = {
    engines: Object.fromEntries(results.map((r) => [r.engine, { label: r.label, version: r.browserVersion ?? null, userAgent: r.userAgent ?? null }])),
    host: out?.host ?? null,
  }
  const firstFailure = results.find((r) => !r.ok)?.error?.message
  return createRow('test_sessions', userId, {
    ...(projectId ? { projectId } : {}),
    url: (results.find((r) => r.finalUrl)?.requestedUrl ?? url).slice(0, 2048),
    status,
    browsers: results.length ? results.map((r) => r.engine) : [],
    categories: ['navigation', 'screenshot', 'javascript', 'network'],
    config: JSON.stringify({ viewport, fullPage }),
    summary: JSON.stringify(summary),
    environment: JSON.stringify(environment),
    ...(firstFailure && !anyOk ? { error: firstFailure.slice(0, 1000) } : {}),
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
  })
}
