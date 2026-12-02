import { apiFetch } from '../../lib/api'
import { createRow } from '../../lib/db'
import { saveDiagnostics } from '../diagnostics/diagnosticsApi'
import { summarizeEngine, toFindingResults } from './viewports'

export const fetchProfiles = () => apiFetch('/api/responsive/profiles')

export const runResponsive = (payload, signal) =>
  apiFetch('/api/responsive/run', { method: 'POST', body: JSON.stringify(payload), signal })

/** Persist a responsive run as a history session plus its layout findings (category "css"). */
export async function saveResponsiveRun({ userId, projectId, out, url, startedAt, landscape }) {
  const engines = out.results.map((r) => r.engine)
  const anyOk = out.results.some((r) => r.viewports.some((v) => v.ok))
  const per = Object.fromEntries(out.results.map((r) => {
    const s = summarizeEngine(r)
    return [r.engine, { ok: s.total > s.failed, status: null, loadMs: null, consoleErrors: 0, failedRequests: 0, blocked: 0, findings: { javascript: 0, network: 0 }, viewports: s.total, overflow: s.overflow, withIssues: s.withIssues }]
  }))
  const row = await createRow('test_sessions', userId, {
    ...(projectId ? { projectId } : {}),
    url: url.slice(0, 2048),
    status: anyOk ? 'completed' : 'failed',
    browsers: engines,
    categories: ['screenshot', 'css'],
    config: JSON.stringify({ kind: 'responsive', landscape: Boolean(landscape), viewports: out.results[0]?.viewports.map((v) => ({ id: v.id, width: v.width, height: v.height })) ?? [] }),
    summary: JSON.stringify({ loadMs: null, engines: per }),
    environment: JSON.stringify({ host: out.host ?? null }),
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
  })
  const findings = anyOk ? await saveDiagnostics({ userId, sessionId: row.$id, results: toFindingResults(out.results) }) : { saved: 0, dropped: 0 }
  return { sessionId: row.$id, findings }
}
