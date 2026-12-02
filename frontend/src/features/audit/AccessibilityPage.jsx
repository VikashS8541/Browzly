import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Accessibility, CheckCircle2, ExternalLink, Search } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { EmptyState } from '../../components/feedback/EmptyState'
import { cn } from '../../lib/cn'
import { useAuditStore } from '../../stores/auditStore'
import { AuditPanel } from './AuditPanel'
import { filterViolations, IMPACTS, IMPACT_TONE, tagLabels } from './auditView'

function Rule({ v }) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={IMPACT_TONE[v.impact]}>{v.impact}</Badge>
        <Badge tone="accent">{v.count} element{v.count === 1 ? '' : 's'}</Badge>
        {tagLabels(v.tags).map((t) => <Badge key={t}>{t}</Badge>)}
      </div>
      <p className="mt-1.5 text-sm font-medium">{v.help} <span className="font-mono text-xs text-muted">({v.id})</span></p>
      <p className="mt-0.5 text-sm text-muted">{v.description}</p>
      {v.helpUrl && <a href={v.helpUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-accent hover:underline">How to fix <ExternalLink aria-hidden className="h-3 w-3" /></a>}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Affected elements{v.count > v.nodes.length ? ` (first ${v.nodes.length} of ${v.count})` : ''}</summary>
        <ul className="mt-2 space-y-2">
          {v.nodes.map((n, i) => (
            <li key={i} className="rounded-lg bg-line/10 p-2">
              <p className="break-all font-mono text-xs">{n.target}</p>
              <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all font-mono text-xs text-muted">{n.html}</pre>
              {n.summary && <pre className="mt-1 whitespace-pre-wrap text-xs">{n.summary}</pre>}
            </li>
          ))}
        </ul>
      </details>
    </li>
  )
}

export default function AccessibilityPage() {
  const run = useAuditStore((s) => s.run)
  const [engine, setEngine] = useState(null)
  const [impact, setImpact] = useState('all')
  const [text, setText] = useState('')
  const results = useMemo(() => (run?.out.results ?? []).filter((r) => r.ok && r.accessibility), [run])
  const failed = (run?.out.results ?? []).filter((r) => !r.ok)
  const current = results.find((r) => r.engine === engine) ?? results[0]
  const a = current?.accessibility
  const shown = a ? filterViolations(a.violations, { impact, text }) : []

  return (
    <>
      <PageHeader title="Accessibility" description="Automated checks with axe-core on the rendered page. They find real problems but cannot judge everything: a full WCAG audit still needs a person using assistive technology." />
      <AuditPanel checks={['accessibility']} cta="Scan for accessibility issues" note="Runs axe-core on the loaded page in each engine. Results are saved to Test history." />
      <div className="mt-6" aria-live="polite">
        {!run || (results.length === 0 && failed.length === 0) ? (
          <EmptyState icon={Accessibility} title="No scan yet" description="Run a scan above. Results come from the real rendered page; nothing is simulated." />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="break-all">{run.url}</span>
              {run.sessionId && <Link className="text-accent hover:underline" to={`/history/${run.sessionId}`}>Saved findings</Link>}
              {run.out.host?.axe && <span>· axe-core {run.out.host.axe}</span>}
            </div>
            {failed.map((r) => <p key={r.engine} role="alert" className="text-sm text-danger">{r.label}: {r.error?.message}</p>)}
            {results.length > 1 && (
              <div role="tablist" aria-label="Browser engine" className="flex flex-wrap gap-2">
                {results.map((r) => (
                  <button key={r.engine} role="tab" type="button" aria-selected={r.engine === current.engine} onClick={() => setEngine(r.engine)}
                    className={cn('rounded-full border px-3 py-1 text-sm', r.engine === current.engine ? 'border-accent bg-accent/15 text-accent' : 'border-line/30 text-muted hover:border-accent/60')}>{r.label}</button>
                ))}
              </div>
            )}
            {a && (
              <>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Accessibility summary">
                  {[['Rules failed', a.totals.rules], ['Elements affected', a.totals.elements], ['Rules passed', a.passes], ['Need review', a.incomplete.length], ['Not applicable', a.inapplicable]].map(([k, v]) => (
                    <Card key={k} className="p-4"><dt className="text-xs text-muted">{k}</dt><dd className="text-xl font-semibold" data-testid={`a11y-${k}`}>{v}</dd></Card>
                  ))}
                </dl>
                <Card className="p-5">
                  <div className="mb-4 grid gap-3 md:grid-cols-[1fr_200px]">
                    <Input icon={Search} type="search" aria-label="Search rules" placeholder="Search rules" value={text} onChange={(e) => setText(e.target.value)} />
                    <Select aria-label="Filter by impact" value={impact} onChange={(e) => setImpact(e.target.value)}>
                      <option value="all">All impacts</option>
                      {IMPACTS.map((i) => <option key={i} value={i}>{i[0].toUpperCase() + i.slice(1)} ({a.totals.byImpact[i] ?? 0})</option>)}
                    </Select>
                  </div>
                  {a.violations.length === 0 ? (
                    <p className="flex items-center justify-center gap-2 py-6 text-sm text-success"><CheckCircle2 aria-hidden className="h-4 w-4" /> axe-core found no violations. This does not prove the page is accessible.</p>
                  ) : shown.length === 0 ? <p className="py-6 text-center text-sm text-muted">No rules match the filters.</p> : (
                    <ul className="divide-y divide-line/15" aria-label="Accessibility violations">{shown.map((v) => <Rule key={v.id} v={v} />)}</ul>
                  )}
                </Card>
                {a.incomplete.length > 0 && (
                  <Card className="p-5">
                    <h2 className="text-sm font-semibold">Needs manual review ({a.incomplete.length})</h2>
                    <p className="mt-1 text-xs text-muted">axe-core could not decide these automatically (for example text over an image). Check them by hand.</p>
                    <ul className="mt-3 space-y-1.5 text-sm">
                      {a.incomplete.map((i) => <li key={i.id}>{i.help} <span className="font-mono text-xs text-muted">({i.id}, {i.count} element{i.count === 1 ? '' : 's'})</span></li>)}
                    </ul>
                  </Card>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </>
  )
}
