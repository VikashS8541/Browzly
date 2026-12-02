import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Gauge } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { EmptyState } from '../../components/feedback/EmptyState'
import { cn } from '../../lib/cn'
import { useAuditStore } from '../../stores/auditStore'
import { formatBytes, formatMs, requestName } from '../diagnostics/networkView'
import { AuditPanel } from './AuditPanel'
import { formatMetric, METRICS, RATING_LABEL, RATING_TONE, typeRows } from './auditView'

function RequestList({ title, rows, mode }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <ol className="space-y-1.5 text-sm">
        {rows.map((r, i) => (
          <li key={i} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate" title={r.url}>{requestName(r.url).name} <span className="text-xs text-muted">{requestName(r.url).host}</span></span>
            <span className="shrink-0 text-xs text-muted">{mode === 'size' ? formatBytes(r.size) : formatMs(r.durationMs)}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export default function PerformancePage() {
  const run = useAuditStore((s) => s.run)
  const [engine, setEngine] = useState(null)
  const results = useMemo(() => (run?.out.results ?? []).filter((r) => r.ok && r.performance), [run])
  const failed = (run?.out.results ?? []).filter((r) => !r.ok)
  const current = results.find((r) => r.engine === engine) ?? results[0]
  const p = current?.performance
  const rows = p ? typeRows(p.resources.byType) : []

  return (
    <>
      <PageHeader title="Performance" description="Real load metrics measured in the browser: paint timings, layout shift, main-thread blocking and what the page downloaded." />
      <AuditPanel checks={['performance']} cta="Measure performance" note="One cold load per engine, no throttling. Results are saved to Test history." />
      <div className="mt-6" aria-live="polite">
        {!run || (results.length === 0 && failed.length === 0) ? (
          <EmptyState icon={Gauge} title="No measurement yet" description="Run a measurement above. Numbers come from the real page load; nothing is estimated except where labelled." />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="break-all">{run.url}</span>
              {run.sessionId && <Link className="text-accent hover:underline" to={`/history/${run.sessionId}`}>Saved findings</Link>}
            </div>
            <p className="rounded-xl border border-line/20 bg-line/10 p-3 text-xs text-muted">
              This is lab data from a single load on the Browzly server ({run.out.host?.platform} {run.out.host?.arch}), with no network or CPU throttling. It will differ from what your visitors experience and varies between runs. Thresholds are the published Core Web Vitals values.
            </p>
            {failed.map((r) => <p key={r.engine} role="alert" className="text-sm text-danger">{r.label}: {r.error?.message}</p>)}
            {results.length > 1 && (
              <div role="tablist" aria-label="Browser engine" className="flex flex-wrap gap-2">
                {results.map((r) => (
                  <button key={r.engine} role="tab" type="button" aria-selected={r.engine === current.engine} onClick={() => setEngine(r.engine)}
                    className={cn('rounded-full border px-3 py-1 text-sm', r.engine === current.engine ? 'border-accent bg-accent/15 text-accent' : 'border-line/30 text-muted hover:border-accent/60')}>{r.label}</button>
                ))}
              </div>
            )}
            {p && (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {METRICS.map((m) => {
                    const value = p.metrics[m.key]
                    const rating = p.ratings[m.key]
                    return (
                      <Card key={m.key} className="p-4" aria-label={m.label}>
                        <p className="text-xs text-muted">{m.label}</p>
                        <p className="mt-1 text-xl font-semibold" data-testid={`perf-${m.key}`}>{formatMetric(m.fmt, value)}</p>
                        <div className="mt-1.5">{rating ? <Badge tone={RATING_TONE[rating]}>{RATING_LABEL[rating]}</Badge> : <Badge>Not reported</Badge>}</div>
                        <p className="mt-2 text-xs text-muted">{m.hint}</p>
                      </Card>
                    )
                  })}
                </div>
                {p.unsupported.length > 0 && <p role="status" className="text-sm text-warning">{current.label} does not expose: {p.unsupported.join(', ')}. Those metrics are shown as “Not reported” rather than guessed.</p>}
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Page summary">
                  {[['Requests', p.resources.totals.requests], ['Downloaded', formatBytes(p.resources.totals.bytes)], ['DOM elements', p.dom.nodes], ['Load event', p.timing ? formatMs(p.timing.loadMs) : '—']].map(([k, v]) => (
                    <Card key={k} className="p-4"><dt className="text-xs text-muted">{k}</dt><dd className="text-xl font-semibold" data-testid={`perf-${k}`}>{v}</dd></Card>
                  ))}
                </dl>
                <Card className="p-5">
                  <h2 className="mb-3 text-sm font-semibold">Downloads by type</h2>
                  <ul className="space-y-2" aria-label="Downloads by type">
                    {rows.map((r) => (
                      <li key={r.type} className="text-sm">
                        <div className="flex justify-between"><span>{r.type} <span className="text-xs text-muted">({r.count})</span></span><span className="text-xs text-muted">{r.label}</span></div>
                        <div aria-hidden className="mt-1 h-1.5 rounded bg-line/15"><div className="h-1.5 rounded bg-accent" style={{ width: `${Math.max(1, r.share * 100)}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-xs text-muted">Sizes are response body sizes as seen by the server{p.resources.dropped ? `; ${p.resources.dropped} requests beyond the 1000-request log were not counted` : ''}.</p>
                </Card>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Card className="min-w-0 p-5"><RequestList title="Largest responses" rows={p.resources.biggest} mode="size" /></Card>
                  <Card className="min-w-0 p-5"><RequestList title="Slowest requests" rows={p.resources.slowest} mode="time" /></Card>
                </div>
                {p.lcpElement && <p className="text-xs text-muted">Largest contentful element: &lt;{p.lcpElement.tag}&gt;{p.lcpElement.size ? `, ${p.lcpElement.size.toLocaleString()} px²` : ''}{p.longTasks ? ` · ${p.longTasks.count} long task${p.longTasks.count === 1 ? '' : 's'}, longest ${p.longTasks.longestMs} ms` : ''}{p.memory ? ` · JS heap ${p.memory.usedJSHeapMB} MB` : ''}</p>}
              </>
            )}
          </div>
        )}
      </div>
    </>
  )
}
