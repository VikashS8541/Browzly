import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bug, Search } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/feedback/EmptyState'
import { engineLabel } from '../../lib/catalog'
import { formatMs } from './networkView'
import { useRunStore } from '../../stores/runStore'
import { RunPanel } from './RunPanel'
import { collectEvents, filterGroups, groupEvents } from './jsView'

const LEVEL_TONE = { error: 'danger', warning: 'warning', info: 'info', log: 'neutral', debug: 'neutral' }
const KIND_LABEL = { uncaught: 'Uncaught error', rejection: 'Unhandled rejection', console: 'Console' }

function Summary({ results }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {results.map((r) => {
        const d = r.diagnostics
        const c = d?.console.counts ?? {}
        return (
          <Card key={r.engine} className="p-4" aria-label={`${r.label} summary`}>
            <p className="font-display text-sm font-semibold">{r.label}</p>
            {!r.ok && <p className="mt-1 text-xs text-danger">{r.error?.message}</p>}
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-xs text-muted">Uncaught errors</dt><dd className="text-lg font-semibold" data-testid={`${r.engine}-uncaught`}>{d?.errors.length ?? 0}</dd></div>
              <div><dt className="text-xs text-muted">Promise rejections</dt><dd className="text-lg font-semibold" data-testid={`${r.engine}-rejections`}>{d?.rejections.length ?? 0}</dd></div>
              <div><dt className="text-xs text-muted">console.error</dt><dd className="text-lg font-semibold">{c.error ?? 0}</dd></div>
              <div><dt className="text-xs text-muted">console.warn</dt><dd className="text-lg font-semibold">{c.warning ?? 0}</dd></div>
            </dl>
          </Card>
        )
      })}
    </div>
  )
}

function EventRow({ g, engineIds }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={LEVEL_TONE[g.level]}>{g.level}</Badge>
        <Badge>{KIND_LABEL[g.kind]}</Badge>
        {g.count > 1 && <Badge tone="accent">×{g.count}</Badge>}
        {g.onlyIn
          ? <Badge tone="warning">Only in {g.onlyIn.map(engineLabel).join(', ')}</Badge>
          : engineIds.length > 1 && <Badge tone="success">All engines</Badge>}
        <span className="text-xs text-muted">first at {formatMs(g.firstMs)}</span>
      </div>
      <p className="mt-1.5 break-words font-mono text-sm">{g.text}</p>
      {g.location?.url && <p className="mt-1 break-all text-xs text-muted">{g.location.url.replace(/\?.*$/, '')}:{g.location.line}:{g.location.column}</p>}
      {g.stack && (
        <details className="mt-1.5 text-xs">
          <summary className="cursor-pointer text-muted">Stack trace</summary>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-line/10 p-2 font-mono">{g.stack}</pre>
        </details>
      )}
    </li>
  )
}

export default function JavaScriptPage() {
  const run = useRunStore((s) => s.run)
  const [level, setLevel] = useState('all')
  const [kind, setKind] = useState('all')
  const [text, setText] = useState('')
  const results = useMemo(() => run?.out?.results ?? [], [run])
  const engineIds = useMemo(() => results.filter((r) => r.diagnostics).map((r) => r.engine), [results])
  const groups = useMemo(() => groupEvents(collectEvents(results), engineIds), [results, engineIds])
  const shown = filterGroups(groups, { level, kind, text })
  const differing = groups.filter((g) => g.onlyIn && g.level !== 'log' && g.level !== 'debug').length

  return (
    <>
      <PageHeader title="JavaScript diagnostics" description="Uncaught errors, unhandled promise rejections and console output from a real page load, per browser engine." />
      <RunPanel />
      <div className="mt-6" aria-live="polite">
        {!run ? (
          <EmptyState icon={Bug} title="No run yet" description="Run a page above. Results come from the real browser, nothing is simulated." />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="break-all">{run.url}</span>
              {run.sessionId && <Link className="text-accent hover:underline" to={`/history/${run.sessionId}`}>Saved findings</Link>}
            </div>
            <Summary results={results} />
            {engineIds.length > 1 && (
              <p className="text-sm" role="status">
                {differing === 0 ? 'No error or warning differs between the selected engines.' : `${differing} error/warning event${differing === 1 ? '' : 's'} appear in only some of the selected engines.`}
              </p>
            )}
            <Card className="p-5">
              <div className="mb-4 grid gap-3 md:grid-cols-[1fr_180px_200px]">
                <Input icon={Search} type="search" aria-label="Search messages" placeholder="Search messages" value={text} onChange={(e) => setText(e.target.value)} />
                <Select aria-label="Filter by level" value={level} onChange={(e) => setLevel(e.target.value)}>
                  <option value="all">All levels</option><option value="errors">Errors</option><option value="warnings">Warnings</option><option value="info">Info and log</option>
                </Select>
                <Select aria-label="Filter by source" value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="all">All sources</option><option value="uncaught">Uncaught errors</option><option value="rejection">Promise rejections</option><option value="console">Console</option>
                </Select>
              </div>
              {shown.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">{groups.length === 0 ? 'The page produced no console output and no JavaScript errors.' : 'No events match the filters.'}</p>
              ) : (
                <ul className="divide-y divide-line/15" aria-label="JavaScript events">
                  {shown.map((g) => <EventRow key={g.key} g={g} engineIds={engineIds} />)}
                </ul>
              )}
            </Card>
          </div>
        )}
      </div>
    </>
  )
}
