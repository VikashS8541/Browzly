import { useMemo, useRef, useState } from 'react'
import { JobProgress } from '../../components/JobProgress'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Globe, Maximize2, Play, Plus, RotateCw, Smartphone, Square } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Modal } from '../../components/ui/Modal'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorState } from '../../components/feedback/ErrorState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { cn } from '../../lib/cn'
import { normalizeHttpUrl } from '../../lib/format'
import { useToastStore } from '../../stores/toastStore'
import { fetchEngines } from '../testing/testingApi'
import { listProjectOptions } from '../projects/projectsApi'
import { useUserId } from '../projects/useProjects'
import { fetchProfiles, runResponsive, saveResponsiveRun } from './responsiveApi'
import { buildViewports, customItem, DEFAULT_SELECTION, MAX_VIEWPORTS, PRESETS, profileItem, summarizeEngine, validateCustom } from './viewports'

const SEV_TONE = { error: 'danger', warning: 'warning', info: 'info' }

function ViewportCard({ v }) {
  const [zoom, setZoom] = useState(false)
  const overflow = v.ok && v.layout.scrollWidth > v.layout.viewportWidth + 1
  return (
    <Card className="flex flex-col p-4" aria-label={`Viewport ${v.label}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 break-words text-sm font-semibold">{v.label}</h3>
        {!v.ok ? <Badge tone="danger">Failed</Badge> : overflow ? <Badge tone="danger">Horizontal scroll +{v.layout.scrollWidth - v.layout.viewportWidth}px</Badge> : v.issues.length ? <Badge tone="warning">{v.issues.length} finding{v.issues.length === 1 ? '' : 's'}</Badge> : <Badge tone="success">No layout problems</Badge>}
      </div>
      {!v.ok ? (
        <p role="alert" className="mt-3 text-sm text-danger">{v.error.message}</p>
      ) : (
        <>
          <div className="relative mt-3 max-h-96 overflow-auto rounded-lg border border-line/20 bg-black/20">
            <img src={`data:${v.screenshot.mime};base64,${v.screenshot.base64}`} alt={`Screenshot at ${v.label}`} className="block w-full" loading="lazy" />
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-muted">
            <span>{v.screenshot.fullPage ? `Full page, ${v.screenshot.height}px tall` : 'Visible area'}{v.profileId ? ' · device emulation' : ''}</span>
            <button type="button" onClick={() => setZoom(true)} className="inline-flex items-center gap-1 text-accent hover:underline"><Maximize2 aria-hidden className="h-3 w-3" /> Enlarge</button>
          </div>
          {v.notes.length > 0 && <ul className="mt-2 space-y-1 text-xs text-muted">{v.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          {v.issues.length > 0 && (
            <ul className="mt-3 space-y-2 text-sm">
              {v.issues.map((i) => (
                <li key={i.title} className="rounded-lg bg-line/10 p-2">
                  <Badge tone={SEV_TONE[i.severity]}>{i.severity}</Badge>
                  <span className="ml-2 break-words">{i.title}</span>
                  {i.details?.culprits?.length > 0 && <p className="mt-1 break-all font-mono text-xs text-muted">Widest: {i.details.culprits.slice(0, 3).map((c) => `${c.selector} (+${c.over}px)`).join(', ')}</p>}
                  {i.details?.sample?.length > 0 && <p className="mt-1 break-all font-mono text-xs text-muted">e.g. {i.details.sample.slice(0, 3).map((c) => `${c.selector}${c.width ? ` ${c.width}×${c.height}` : ` ${c.fontSize}px`}`).join(', ')}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {zoom && v.ok && (
        <Modal open onClose={() => setZoom(false)} title={v.label} size="xl">
          <img src={`data:${v.screenshot.mime};base64,${v.screenshot.base64}`} alt={`Screenshot at ${v.label}, enlarged`} className="mx-auto max-w-full rounded-lg" />
        </Modal>
      )}
    </Card>
  )
}

export default function ResponsivePage() {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToastStore((s) => s.push)
  const [params] = useSearchParams()
  const [url, setUrl] = useState(params.get('url') ?? '')
  const [projectId, setProjectId] = useState(params.get('project') ?? '')
  const [selected, setSelected] = useState(DEFAULT_SELECTION)
  const [extra, setExtra] = useState([]) // custom sizes added by the user
  const [engines, setEngines] = useState(['chromium'])
  const [landscape, setLandscape] = useState(false)
  const [fullPage, setFullPage] = useState(true)
  const [onlyProblems, setOnlyProblems] = useState(false)
  const [custom, setCustom] = useState({ width: '', height: '' })
  const [error, setError] = useState('')
  const [engineTab, setEngineTab] = useState(null)
  const [output, setOutput] = useState(null)
  const abortRef = useRef(null)

  const engineQ = useQuery({ queryKey: ['engines'], queryFn: fetchEngines, staleTime: 5 * 60 * 1000, retry: 1 })
  const profilesQ = useQuery({ queryKey: ['profiles'], queryFn: fetchProfiles, staleTime: Infinity, retry: 1 })
  const projects = useQuery({ queryKey: ['projects', 'names', userId], queryFn: () => listProjectOptions(userId), enabled: Boolean(userId) })

  const catalog = useMemo(() => [...PRESETS, ...(profilesQ.data?.profiles ?? []).map(profileItem), ...extra], [profilesQ.data, extra])
  const items = catalog.filter((c) => selected.includes(c.id))
  const groups = [...new Set(catalog.map((c) => c.group))]

  const run = useMutation({
    mutationFn: async ({ body }) => {
      const ctrl = (abortRef.current = new AbortController())
      const startedAt = new Date()
      const out = await runResponsive(body, ctrl.signal)
      let saved = true
      let sessionId = null
      try {
        const r = await saveResponsiveRun({ userId, projectId, out, url: body.url, startedAt, landscape })
        sessionId = r.sessionId
      } catch {
        saved = false
      }
      return { out, saved, sessionId }
    },
    onSuccess: (res) => {
      setOutput(res)
      setEngineTab(res.out.results[0]?.engine ?? null)
      qc.invalidateQueries({ queryKey: ['history'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      if (!res.saved) toast('The run finished, but saving it to History failed.', 'warning')
    },
    onError: (err) => {
      if (err.name === 'AbortError') toast('Run cancelled', 'warning')
      else toast(err.message, 'danger')
    },
  })

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= MAX_VIEWPORTS ? s : [...s, id]))
  const toggleEngine = (id) => setEngines((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const addCustom = () => {
    const msg = validateCustom(custom.width, custom.height)
    if (msg) return setError(msg)
    const item = customItem(Number(custom.width), Number(custom.height))
    if (!catalog.some((c) => c.id === item.id)) setExtra((e) => [...e, item])
    if (!selected.includes(item.id) && selected.length < MAX_VIEWPORTS) setSelected((s) => [...s, item.id])
    setCustom({ width: '', height: '' })
    setError('')
  }

  const submit = (e) => {
    e.preventDefault()
    const normalized = normalizeHttpUrl(url)
    if (!normalized) return setError('Enter a valid http:// or https:// URL')
    if (!items.length) return setError('Select at least one viewport')
    if (!engines.length) return setError('Select at least one browser engine')
    setError('')
    setOutput(null)
    run.mutate({ body: { url: normalized, engines, viewports: buildViewports(items, landscape), fullPage, observeMs: 500 } })
  }

  const engineList = engineQ.data?.engines ?? []
  const current = output?.out.results.find((r) => r.engine === engineTab) ?? output?.out.results[0]
  const summary = current && summarizeEngine(current)
  const shown = current?.viewports.filter((v) => !onlyProblems || !v.ok || v.issues.length > 0) ?? []

  return (
    <>
      <PageHeader title="Responsive testing" description="Load your page at several screen sizes in real browsers and measure what breaks: horizontal scroll, tap targets, small text and a missing viewport tag." />
      <Card className="p-5 sm:p-6">
        <form onSubmit={submit} noValidate className="space-y-5">
          <Input label="Website URL" icon={Globe} type="url" inputMode="url" placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)}
            error={error && /URL/.test(error) ? error : undefined} hint="Public http/https sites only. Local and private addresses are blocked." />

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Browser engines</legend>
            {engineQ.isPending ? <Skeleton className="h-12 rounded-xl" /> : engineQ.isError ? (
              <p role="alert" className="text-sm text-danger">Cannot reach the Browzly backend: {engineQ.error.message}</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {engineList.map((e) => (
                  <label key={e.id} className={cn('flex items-center gap-2 rounded-xl border px-3 py-2 text-sm', e.available ? 'cursor-pointer border-line/30' : 'cursor-not-allowed border-line/15 opacity-60')}>
                    <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={engines.includes(e.id) && e.available} disabled={!e.available} onChange={() => toggleEngine(e.id)} />
                    {e.label.replace(' (Playwright build)', '')}
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend className="mb-2 flex flex-wrap items-center gap-2 text-sm font-medium">Viewports <Badge tone="accent">{items.length}/{MAX_VIEWPORTS} selected</Badge></legend>
            <div className="space-y-3">
              {groups.map((g) => (
                <div key={g}>
                  <p className="mb-1.5 text-xs uppercase tracking-wide text-muted">{g}</p>
                  <div className="flex flex-wrap gap-2">
                    {catalog.filter((c) => c.group === g).map((c) => {
                      const on = selected.includes(c.id)
                      return (
                        <button key={c.id} type="button" aria-pressed={on} onClick={() => toggle(c.id)}
                          className={cn('rounded-full border px-3 py-1 text-xs', on ? 'border-accent bg-accent/15 text-accent' : 'border-line/30 text-muted hover:border-accent/60')}>
                          {c.label}{c.profileId ? ` · ${c.width}×${c.height}` : ''}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
              {profilesQ.isError && <p className="text-xs text-warning">Device profiles could not be loaded; presets still work.</p>}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <Input label="Custom width" inputMode="numeric" className="w-32" value={custom.width} onChange={(e) => setCustom({ ...custom, width: e.target.value })} />
              <Input label="Custom height" inputMode="numeric" className="w-32" value={custom.height} onChange={(e) => setCustom({ ...custom, height: e.target.value })} />
              <Button variant="secondary" onClick={addCustom}><Plus aria-hidden className="h-4 w-4" /> Add size</Button>
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-xs text-muted"><Smartphone aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Device profiles emulate screen size, pixel ratio, touch and user agent. They are not the real devices or their own browsers.</p>
          </fieldset>

          <div className="grid gap-4 md:grid-cols-2">
            <Select label="Project (optional)" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {(projects.data ?? []).map((p) => <option key={p.$id} value={p.$id}>{p.name}</option>)}
            </Select>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={landscape} onChange={(e) => setLandscape(e.target.checked)} /> <RotateCw aria-hidden className="h-4 w-4" /> Landscape (swaps phone and tablet sizes)</label>
              <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={fullPage} onChange={(e) => setFullPage(e.target.checked)} /> Capture the full page height (up to 8,000 px)</label>
            </div>
          </div>

          {error && !/URL/.test(error) && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={run.isPending} disabled={engineQ.isError}><Play aria-hidden className="h-4 w-4" /> Run responsive test</Button>
            {run.isPending && <Button variant="secondary" onClick={() => abortRef.current?.abort()}><Square aria-hidden className="h-4 w-4" /> Cancel</Button>}
            <p className="text-xs text-muted">Each viewport is a separate real page load, so this can take a minute. Screenshots are shown here and not stored.</p>
          </div>
        </form>
      </Card>

      <div className="mt-6" aria-live="polite">
        {run.isPending && <JobProgress />}
        {run.isPending && <div role="status" aria-label="Running responsive test" className="grid gap-4 md:grid-cols-3"><Skeleton className="h-72 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>}
        {run.isError && run.error.name !== 'AbortError' && <ErrorState title="The responsive test could not run" message={run.error.message} />}
        {!run.isPending && !output && !run.isError && <EmptyState icon={Smartphone} title="No results yet" description="Choose viewports and run a test. Everything shown comes from real browser page loads." />}
        {output && current && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span className="break-all">{output.out.url}</span>
              {output.sessionId && <Link className="text-accent hover:underline" to={`/history/${output.sessionId}`}>Saved findings</Link>}
            </div>
            {output.out.results.length > 1 && (
              <div role="tablist" aria-label="Browser engine" className="flex flex-wrap gap-2">
                {output.out.results.map((r) => (
                  <button key={r.engine} role="tab" type="button" aria-selected={r.engine === current.engine} onClick={() => setEngineTab(r.engine)}
                    className={cn('rounded-full border px-3 py-1 text-sm', r.engine === current.engine ? 'border-accent bg-accent/15 text-accent' : 'border-line/30 text-muted hover:border-accent/60')}>{r.label}</button>
                ))}
              </div>
            )}
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Responsive summary">
              {[['Viewports', summary.total], ['With horizontal scroll', summary.overflow], ['With findings', summary.withIssues], ['Failed to load', summary.failed]].map(([k, v]) => (
                <Card key={k} className="p-4"><dt className="text-xs text-muted">{k}</dt><dd className="text-xl font-semibold" data-testid={`resp-${k}`}>{v}</dd></Card>
              ))}
            </dl>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} /> Only show viewports with problems</label>
            {shown.length === 0 ? <p className="py-6 text-center text-sm text-muted">No viewports have problems.</p> : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shown.map((v) => <ViewportCard key={`${current.engine}-${v.id}`} v={v} />)}</div>
            )}
          </div>
        )}
      </div>
    </>
  )
}
