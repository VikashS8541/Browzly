import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, FileText } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Select } from '../../components/ui/Select'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorState } from '../../components/feedback/ErrorState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { engineLabel } from '../../lib/catalog'
import { listDiagnostics } from './diagnosticsApi'

const TONE = { critical: 'danger', error: 'danger', warning: 'warning', info: 'info' }

function parseDetails(row) {
  try { return JSON.parse(row.details) } catch { return {} }
}

/** Findings persisted for one test session. Titles and URLs were masked before being saved. */
export default function SessionDetailPage() {
  const { id } = useParams()
  const [category, setCategory] = useState('all')
  const [severity, setSeverity] = useState('all')
  const q = useQuery({ queryKey: ['diagnostics', id], queryFn: () => listDiagnostics(id) })
  const rows = useMemo(
    () => (q.data ?? []).filter((r) => (category === 'all' || r.category === category) && (severity === 'all' || r.severity === severity)),
    [q.data, category, severity],
  )

  return (
    <>
      <PageHeader title="Session findings" description="Problems detected during this saved test run." />
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Link to="/history" className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"><ArrowLeft aria-hidden className="h-4 w-4" /> Back to Test history</Link>
        <Link to={`/reports?session=${id}`} className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"><FileText aria-hidden className="h-4 w-4" /> Create a report</Link>
      </div>
      {q.isPending ? <Skeleton className="h-40 rounded-2xl" /> : q.isError ? <ErrorState title="Could not load findings" message={q.error.message} onRetry={q.refetch} /> : q.data.length === 0 ? (
        <EmptyState title="No findings saved for this session" description="Either the run found no problems, or it was recorded before diagnostics existed." />
      ) : (
        <Card className="p-5">
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="all">All categories</option><option value="javascript">JavaScript</option><option value="network">Network</option><option value="css">Layout (responsive)</option><option value="accessibility">Accessibility</option><option value="performance">Performance</option>
            </Select>
            <Select label="Severity" value={severity} onChange={(e) => setSeverity(e.target.value)}>
              <option value="all">All severities</option><option value="critical">Critical</option><option value="error">Error</option><option value="warning">Warning</option><option value="info">Info</option>
            </Select>
          </div>
          {rows.length === 0 ? <p className="py-6 text-center text-sm text-muted">No findings match the filters.</p> : (
            <ul className="divide-y divide-line/15" aria-label="Findings">
              {rows.map((r) => {
                const d = parseDetails(r)
                return (
                  <li key={r.$id} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={TONE[r.severity]}>{r.severity}</Badge><Badge>{r.category}</Badge><Badge>{engineLabel(r.browser)}</Badge>
                      {r.count > 1 && <Badge tone="accent">×{r.count}</Badge>}
                    </div>
                    <p className="mt-1.5 break-words font-mono text-sm">{r.title}</p>
                    {d.stack && <details className="mt-1 text-xs"><summary className="cursor-pointer text-muted">Stack trace</summary><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-line/10 p-2 font-mono">{d.stack}</pre></details>}
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      )}
    </>
  )
}
