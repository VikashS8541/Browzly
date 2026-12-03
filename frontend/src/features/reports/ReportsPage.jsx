import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FileJson, FileText, Trash2 } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card, CardHeader } from '../../components/ui/Card'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { formatDateTime } from '../../lib/format'
import { useToastStore } from '../../stores/toastStore'
import { useUserId } from '../projects/useProjects'
import { listSessions } from '../history/sessionsApi'
import { buildReport, reportFileName } from './reportBuilder'
import { downloadBlob, fetchPdf, fetchStoredReport, jsonBlob, listReports, loadFindings, removeReport, saveReport } from './reportsApi'

const SEV_TONE = { critical: 'danger', error: 'danger', warning: 'warning', info: 'info' }

function Preview({ report }) {
  const sev = Object.entries(report.summary.bySeverity)
  return (
    <div data-testid="report-preview" className="mt-4 rounded-xl border border-line/20 p-4 text-sm">
      <p className="font-medium break-all">{report.session.url}</p>
      <p className="mt-1 text-muted">{report.session.browsers.join(', ') || 'No browsers recorded'} · {report.session.categories.join(', ') || 'no checks recorded'} · {report.session.status}</p>
      <p className="mt-3 font-medium" data-testid="report-total">{report.summary.total} finding{report.summary.total === 1 ? '' : 's'}</p>
      {sev.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{sev.map(([k, v]) => <Badge key={k} tone={SEV_TONE[k] ?? 'neutral'}>{k}: {v}</Badge>)}</div>}
      <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted">{report.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </div>
  )
}

/** Build a report from a saved session's real findings, export it as PDF or JSON, and keep copies in Appwrite Storage. */
export default function ReportsPage() {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToastStore((s) => s.push)
  const [params] = useSearchParams()
  const [sessionId, setSessionId] = useState(params.get('session') ?? '')
  const [pendingDelete, setPendingDelete] = useState(null)

  const sessionsQ = useQuery({ queryKey: ['history', 'report-sessions', userId], queryFn: () => listSessions({ userId, pageSize: 100 }), enabled: Boolean(userId) })
  const sessions = useMemo(() => sessionsQ.data?.rows ?? [], [sessionsQ.data])
  const session = sessions.find((s) => s.$id === sessionId)
  const findingsQ = useQuery({ queryKey: ['diagnostics', sessionId], queryFn: () => loadFindings(sessionId), enabled: Boolean(session) })
  const report = useMemo(() => (session && findingsQ.data ? buildReport({ session, findings: findingsQ.data }) : null), [session, findingsQ.data])
  const savedQ = useQuery({ queryKey: ['reports', userId], queryFn: () => listReports(userId), enabled: Boolean(userId) })

  const make = useMutation({
    mutationFn: async ({ format, keep }) => {
      const fresh = buildReport({ session, findings: findingsQ.data })
      const blob = format === 'pdf' ? await fetchPdf(fresh) : jsonBlob(fresh)
      downloadBlob(blob, reportFileName(fresh, format))
      let saved = null
      if (keep) {
        try { saved = await saveReport({ userId, sessionId, report: fresh, format, blob }) } catch { saved = false }
      }
      return { saved }
    },
    onSuccess: ({ saved }) => {
      if (saved) qc.invalidateQueries({ queryKey: ['reports', userId] })
      if (saved === false) toast('The report was downloaded, but saving a copy failed.', 'warning')
      else toast(saved ? 'Report downloaded and saved.' : 'Report downloaded.', 'success')
    },
    onError: (err) => toast(err.message, 'danger'),
  })
  const [keep, setKeep] = useState(true)

  const download = useMutation({
    mutationFn: async (row) => downloadBlob(await fetchStoredReport(row), `${row.title.replace(/[^a-z0-9.-]+/gi, '-').slice(0, 80)}.${row.format}`),
    onError: (err) => toast(err.message, 'danger'),
  })
  const remove = useMutation({
    mutationFn: removeReport,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['reports', userId] }); setPendingDelete(null); toast('Report deleted', 'success') },
    onError: (err) => { setPendingDelete(null); toast(err.message, 'danger') },
  })

  const saved = savedQ.data ?? []
  return (
    <>
      <PageHeader title="Reports" description="Export a saved test run's findings as a PDF or JSON file." />
      <Card>
        <CardHeader title="Create a report" description="Reports use the findings saved in Test history. Screenshots and raw network logs are not stored, so they are not included." />
        <div className="space-y-4 p-5">
          {sessionsQ.isPending ? <Skeleton className="h-12 rounded-xl" /> : sessionsQ.isError ? (
            <ErrorState title="Could not load test history" message={sessionsQ.error.message} onRetry={sessionsQ.refetch} />
          ) : sessions.length === 0 ? (
            <EmptyState title="No test sessions yet" description="Run a test first. Reports are made from saved test runs." />
          ) : (
            <Select label="Test session" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
              <option value="">Choose a saved session…</option>
              {sessions.map((s) => <option key={s.$id} value={s.$id}>{formatDateTime(s.startedAt || s.$createdAt)} · {s.url.slice(0, 70)} · {s.status}</option>)}
            </Select>
          )}
          {sessionId && !session && sessionsQ.isSuccess && <p role="alert" className="text-sm text-danger">That session was not found. It may have been deleted.</p>}
          {session && (findingsQ.isPending ? <Skeleton className="h-24 rounded-xl" /> : findingsQ.isError ? (
            <ErrorState title="Could not load findings" message={findingsQ.error.message} onRetry={findingsQ.refetch} />
          ) : (
            <>
              <Preview report={report} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
                Keep a copy under Saved reports
              </label>
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => make.mutate({ format: 'pdf', keep })} loading={make.isPending && make.variables?.format === 'pdf'} disabled={make.isPending}><FileText aria-hidden className="h-4 w-4" /> Download PDF</Button>
                <Button variant="secondary" onClick={() => make.mutate({ format: 'json', keep })} loading={make.isPending && make.variables?.format === 'json'} disabled={make.isPending}><FileJson aria-hidden className="h-4 w-4" /> Download JSON</Button>
              </div>
            </>
          ))}
        </div>
      </Card>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Saved reports</h2>
      {savedQ.isPending ? <Skeleton className="h-20 rounded-2xl" /> : savedQ.isError ? <ErrorState title="Could not load saved reports" message={savedQ.error.message} onRetry={savedQ.refetch} /> : saved.length === 0 ? (
        <EmptyState icon={FileText} title="No saved reports" description="Reports you keep a copy of appear here." />
      ) : (
        <ul aria-label="Saved reports" className="space-y-3">
          {saved.map((r) => (
            <li key={r.$id}>
              <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium" title={r.title}>{r.title}</p>
                  <p className="text-xs text-muted"><Badge tone="accent">{r.format.toUpperCase()}</Badge> <span className="ml-2">{formatDateTime(r.$createdAt)}</span></p>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => download.mutate(r)} loading={download.isPending && download.variables?.$id === r.$id}><Download aria-hidden className="h-4 w-4" /> Download</Button>
                  <Button variant="ghost" size="sm" aria-label={`Delete ${r.title}`} onClick={() => setPendingDelete(r)}><Trash2 aria-hidden className="h-4 w-4" /></Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={Boolean(pendingDelete)} onClose={() => setPendingDelete(null)} danger loading={remove.isPending} confirmLabel="Delete"
        title="Delete this report?" message="The stored file is deleted permanently. You can generate the report again from Test history." onConfirm={() => remove.mutate(pendingDelete)} />
    </>
  )
}
