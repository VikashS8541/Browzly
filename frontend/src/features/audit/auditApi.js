import { apiFetch } from '../../lib/api'
import { createRow } from '../../lib/db'
import { saveDiagnostics } from '../diagnostics/diagnosticsApi'

export const runAudit = (payload, signal) =>
  apiFetch('/api/audit/run', { method: 'POST', body: JSON.stringify(payload), signal })

/** Persist an audit as a history session plus its findings (category accessibility / performance). */
export async function saveAuditRun({ userId, projectId, out, startedAt }) {
  const anyOk = out.results.some((r) => r.ok)
  const per = Object.fromEntries(out.results.map((r) => [r.engine, {
    ok: r.ok, status: r.status ?? null, loadMs: r.performance?.timing?.loadMs ?? null, consoleErrors: 0, failedRequests: 0, blocked: 0,
    findings: { javascript: 0, network: 0 },
    ...(r.accessibility ? { a11yRules: r.accessibility.totals.rules } : {}),
    ...(r.performance ? { lcp: r.performance.metrics.lcp, cls: r.performance.metrics.cls } : {}),
    ...(r.ok ? {} : { error: r.error?.code }),
  }]))
  const row = await createRow('test_sessions', userId, {
    ...(projectId ? { projectId } : {}),
    url: out.url.slice(0, 2048),
    status: anyOk ? 'completed' : 'failed',
    browsers: out.results.map((r) => r.engine),
    categories: out.checks,
    config: JSON.stringify({ kind: 'audit', checks: out.checks, viewport: out.viewport }),
    summary: JSON.stringify({ loadMs: null, engines: per }),
    environment: JSON.stringify({ host: out.host ?? null }),
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
  })
  const findings = anyOk ? await saveDiagnostics({ userId, sessionId: row.$id, results: out.results.map((r) => ({ engine: r.engine, diagnostics: { issues: r.issues ?? [] } })) }) : { saved: 0, dropped: 0 }
  return { sessionId: row.$id, findings }
}
