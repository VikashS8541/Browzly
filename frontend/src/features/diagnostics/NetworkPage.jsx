import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, Network, Search, X } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/feedback/EmptyState'
import { cn } from '../../lib/cn'
import { useRunStore } from '../../stores/runStore'
import { RunPanel } from './RunPanel'
import {
  filterRequests, formatBytes, formatMs, requestName, sortRequests, statusClass, STATUS_FILTERS, TYPE_BUCKETS,
} from './networkView'

const TONE = { '2xx': 'success', '3xx': 'info', '4xx': 'warning', '5xx': 'danger', failed: 'danger', blocked: 'warning' }
const statusText = (n) => (n.blocked ? 'Blocked' : n.error ? 'Failed' : n.status ?? '—')

function StatusBadge({ n }) {
  return <Badge tone={TONE[statusClass(n)] ?? 'neutral'}>{statusText(n)}</Badge>
}

function Waterfall({ n, total }) {
  const left = total ? Math.min(((n.startMs || 0) / total) * 100, 99) : 0
  const width = total ? Math.max(0.8, ((n.durationMs || 0) / total) * 100) : 0
  return (
    <div aria-hidden className="relative h-2 w-full rounded bg-line/15">
      <span className={cn('absolute top-0 h-2 rounded', n.error || n.status >= 400 ? 'bg-danger' : 'bg-accent')} style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }} />
    </div>
  )
}

function Headers({ title, headers }) {
  const keys = Object.keys(headers ?? {})
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h4>
      {keys.length === 0 ? <p className="text-xs text-muted">None captured</p> : (
        <dl className="space-y-0.5 font-mono text-xs">
          {keys.map((k) => <div key={k} className="break-all"><dt className="inline font-semibold">{k}: </dt><dd className="inline">{headers[k]}</dd></div>)}
        </dl>
      )}
    </div>
  )
}

function Details({ n, onClose }) {
  return (
    <Card className="p-5" role="region" aria-label="Request details">
      <div className="flex items-start justify-between gap-3">
        <p className="break-all font-mono text-sm">{n.method} {n.url}</p>
        <button type="button" onClick={onClose} aria-label="Close details" className="rounded-lg p-1 text-muted hover:bg-line/15"><X aria-hidden className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <StatusBadge n={n} />
        {n.statusText && <span className="text-muted">{n.statusText}</span>}
        <Badge>{n.type}</Badge>
        {n.mimeType && <span className="text-muted">{n.mimeType}</span>}
        <span className="text-muted">started {formatMs(n.startMs)} · took {formatMs(n.durationMs)} · {formatBytes(n.size)}</span>
      </div>
      {n.error && <p className="mt-3 text-sm text-danger">Failure: {n.error}</p>}
      {n.blocked && <p className="mt-3 text-sm text-warning">Blocked by Browzly: {n.blocked}</p>}
      {n.redirectTo && <p className="mt-3 break-all text-sm">Redirects to <span className="font-mono">{n.redirectTo}</span></p>}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Headers title="Request headers" headers={n.requestHeaders} />
        <Headers title="Response headers" headers={n.responseHeaders} />
      </div>
      <p className="mt-3 text-xs text-muted">Cookies, authorization and token headers are redacted by the server before they reach your browser.</p>
    </Card>
  )
}

const COLS = [['name', 'Name'], ['status', 'Status'], ['type', 'Type'], ['size', 'Size'], ['time', 'Time']]

export default function NetworkPage() {
  const run = useRunStore((s) => s.run)
  const results = useMemo(() => (run?.out?.results ?? []).filter((r) => r.diagnostics), [run])
  const [engine, setEngine] = useState(null)
  const [type, setType] = useState('all')
  const [status, setStatus] = useState('all')
  const [text, setText] = useState('')
  const [sort, setSort] = useState({ key: 'start', dir: 'asc' })
  const [selected, setSelected] = useState(null)

  const current = results.find((r) => r.engine === engine) ?? results[0]
  const net = current?.diagnostics.network
  const rows = useMemo(
    () => (net ? sortRequests(filterRequests(net.entries, { type, status, text }), sort.key, sort.dir) : []),
    [net, type, status, text, sort],
  )
  const open = net?.entries.find((n) => n.id === selected)
  const total = net?.totals.finishMs ?? 0
  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))

  return (
    <>
      <PageHeader title="Network inspector" description="Every request the real browser made: status, timing, size, redirects and failures. Headers are captured with credentials redacted." />
      <RunPanel cta="Capture network" />
      <div className="mt-6" aria-live="polite">
        {!run || !current ? (
          <EmptyState icon={Network} title="No capture yet" description="Run a page above to capture its real network activity." />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="break-all">{run.url}</span>
              {run.sessionId && <Link className="text-accent hover:underline" to={`/history/${run.sessionId}`}>Saved findings</Link>}
            </div>
            {results.length > 1 && (
              <div role="tablist" aria-label="Browser engine" className="flex flex-wrap gap-2">
                {results.map((r) => (
                  <button key={r.engine} role="tab" type="button" aria-selected={r.engine === current.engine} onClick={() => { setEngine(r.engine); setSelected(null) }}
                    className={cn('rounded-full border px-3 py-1 text-sm', r.engine === current.engine ? 'border-accent bg-accent/15 text-accent' : 'border-line/30 text-muted hover:border-accent/60')}>
                    {r.label}
                  </button>
                ))}
              </div>
            )}
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Network summary">
              {[['Requests', net.totals.requests], ['Failed', net.totals.failed], ['Transferred', formatBytes(net.totals.bytes)], ['Finished at', formatMs(net.totals.finishMs)]].map(([k, v]) => (
                <Card key={k} className="p-4"><dt className="text-xs text-muted">{k}</dt><dd className="text-xl font-semibold" data-testid={`net-${k}`}>{v}</dd></Card>
              ))}
            </dl>
            {net.dropped > 0 && <p role="status" className="text-sm text-warning">{net.dropped} further requests were not recorded (log is capped at 1000).</p>}

            <Card className="p-5">
              <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter by type">
                {TYPE_BUCKETS.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={type === id} onClick={() => setType(id)}
                    className={cn('rounded-full border px-3 py-1 text-xs', type === id ? 'border-accent bg-accent/15 text-accent' : 'border-line/30 text-muted hover:border-accent/60')}>{label}</button>
                ))}
              </div>
              <div className="mb-4 grid gap-3 md:grid-cols-[1fr_220px]">
                <Input icon={Search} type="search" aria-label="Search requests" placeholder="Search by URL or MIME type" value={text} onChange={(e) => setText(e.target.value)} />
                <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
                  {STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              </div>
              <p className="mb-2 text-xs text-muted">Showing {rows.length} of {net.entries.length} requests</p>

              {rows.length === 0 ? <p className="py-6 text-center text-sm text-muted">No requests match the filters.</p> : (
                <>
                  <div className="hidden max-h-[560px] overflow-auto md:block">
                    <table className="w-full text-left text-sm">
                      <caption className="sr-only">Network requests</caption>
                      <thead className="sticky top-0 z-10 border-b border-line/20 bg-surface text-xs uppercase tracking-wide text-muted">
                        <tr>
                          {COLS.map(([k, l]) => (
                            <th key={k} scope="col" aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined} className="px-2 py-2 font-medium">
                              <button type="button" onClick={() => sortBy(k)} className="inline-flex items-center gap-1 uppercase hover:text-fg">
                                {l}{sort.key === k && (sort.dir === 'asc' ? <ArrowUp aria-hidden className="h-3 w-3" /> : <ArrowDown aria-hidden className="h-3 w-3" />)}
                              </button>
                            </th>
                          ))}
                          <th scope="col" className="w-[26%] px-2 py-2 font-medium"><button type="button" onClick={() => sortBy('start')} className="uppercase hover:text-fg">Waterfall</button></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/15">
                        {rows.map((n) => {
                          const r = requestName(n.url)
                          return (
                            <tr key={n.id} className={cn('cursor-pointer hover:bg-line/10', selected === n.id && 'bg-accent/10')} onClick={() => setSelected(n.id)}>
                              <td className="max-w-[260px] px-2 py-2">
                                <button type="button" className="block max-w-full truncate text-left font-medium hover:underline" title={n.url} onClick={(e) => { e.stopPropagation(); setSelected(n.id) }}>{r.name}</button>
                                <span className="block truncate text-xs text-muted">{r.host}</span>
                              </td>
                              <td className="px-2 py-2"><StatusBadge n={n} /></td>
                              <td className="px-2 py-2 text-muted">{n.type}</td>
                              <td className="whitespace-nowrap px-2 py-2 text-muted">{formatBytes(n.size)}</td>
                              <td className="whitespace-nowrap px-2 py-2 text-muted">{formatMs(n.durationMs)}</td>
                              <td className="px-2 py-2"><Waterfall n={n} total={total} /></td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <ul className="space-y-2 md:hidden" aria-label="Network requests">
                    {rows.map((n) => (
                      <li key={n.id}>
                        <button type="button" onClick={() => setSelected(n.id)} className="w-full rounded-xl border border-line/20 p-3 text-left">
                          <div className="flex items-center justify-between gap-2"><span className="min-w-0 truncate text-sm font-medium">{requestName(n.url).name}</span><StatusBadge n={n} /></div>
                          <p className="mt-1 break-all text-xs text-muted">{n.type} · {formatBytes(n.size)} · {formatMs(n.durationMs)}</p>
                          <div className="mt-2"><Waterfall n={n} total={total} /></div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
            {open && <Details n={open} onClose={() => setSelected(null)} />}
          </div>
        )}
      </div>
    </>
  )
}
