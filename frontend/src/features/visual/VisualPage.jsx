import { useState } from 'react'
import { JobProgress } from '../../components/JobProgress'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bookmark, GitCompare, Globe, Play, RefreshCw, Save, Trash2 } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { VIEWPORT_GROUPS } from '../../lib/catalog'
import { cn } from '../../lib/cn'
import { formatDateTime, normalizeHttpUrl } from '../../lib/format'
import { useToastStore } from '../../stores/toastStore'
import { fetchEngines, runTest } from '../testing/testingApi'
import { useUserId } from '../projects/useProjects'
import { DiffViewer } from './DiffViewer'
import { engineName, verdict } from './visualView'
import {
  compareImages, deleteBaseline, deleteComparison, fetchStoredPng, listBaselines, listComparisons, listScreenshotsById,
  metaOf, saveBaseline, saveComparison,
} from './visualApi'

const sizeValue = (w, h) => `${w}x${h}`

function ComparisonCard({ item, tolerance, onSave, onBaseline, busy }) {
  const v = verdict(item.result.diffPercent, tolerance)
  return (
    <Card className="p-5" aria-label={item.title}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h3 className="mr-auto min-w-0 break-words font-display text-base font-semibold">{item.title}</h3>
        <Badge tone={v.tone}>{v.label}</Badge>
        <span className="text-sm" data-testid="diff-percent">{item.result.diffPercent}% of pixels differ</span>
      </div>
      <DiffViewer a={item.a} b={item.b} result={item.result} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {item.saved ? <Badge tone="success">Saved</Badge> : <Button variant="secondary" size="sm" onClick={() => onSave(item)} loading={busy === `save-${item.id}`}><Save aria-hidden className="h-4 w-4" /> Save comparison</Button>}
          {[item.a, item.b].filter((s) => !s.row).map((s) => (
            <Button key={s.label} variant="ghost" size="sm" onClick={() => onBaseline(item, s)} loading={busy === `base-${item.id}-${s.label}`}><Bookmark aria-hidden className="h-4 w-4" /> Save {s.label} as baseline</Button>
          ))}
      </div>
    </Card>
  )
}

export default function VisualPage() {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToastStore((s) => s.push)
  const [url, setUrl] = useState('')
  const [engines, setEngines] = useState(['chromium', 'firefox'])
  const [reference, setReference] = useState('chromium')
  const [size, setSize] = useState(sizeValue(1366, 768))
  const [fullPage, setFullPage] = useState(true)
  const [threshold, setThreshold] = useState(0.1)
  const [tolerance, setTolerance] = useState(0.5)
  const [error, setError] = useState('')
  const [items, setItems] = useState([])
  const [captured, setCaptured] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)

  const enginesQ = useQuery({ queryKey: ['engines'], queryFn: fetchEngines, staleTime: 5 * 60 * 1000, retry: 1 })
  const baselinesQ = useQuery({ queryKey: ['visual', 'baselines', userId], queryFn: () => listBaselines(userId), enabled: Boolean(userId) })
  const savedQ = useQuery({
    queryKey: ['visual', 'comparisons', userId],
    queryFn: async () => ({ comparisons: await listComparisons(userId), shots: await listScreenshotsById(userId) }),
    enabled: Boolean(userId),
  })
  const refresh = () => qc.invalidateQueries({ queryKey: ['visual'] })
  const upsert = (item) => setItems((list) => [item, ...list.filter((i) => i.id !== item.id)])

  const capture = useMutation({
    mutationFn: async (p) => {
      const out = await runTest({ url: p.url, engines: p.engines, viewport: p.viewport, fullPage: p.fullPage, observeMs: 500 })
      const shots = out.results.filter((r) => r.ok && r.screenshot).map((r) => ({ engine: r.engine, label: engineName(r.engine), b64: r.screenshot.base64 }))
      const failed = out.results.filter((r) => !r.ok || !r.screenshot).map((r) => ({ engine: r.engine, message: r.error?.message ?? 'No screenshot' }))
      const ref = shots.find((s) => s.engine === p.reference) ?? shots[0]
      const comparisons = []
      for (const other of shots) {
        if (other === ref) continue
        const result = await compareImages(ref.b64, other.b64, p.threshold)
        comparisons.push({ id: `x-${other.engine}`, title: `${ref.label} vs ${other.label}`, a: ref, b: other, result, url: p.url, viewport: p.viewport, fullPage: p.fullPage })
      }
      return { shots, failed, comparisons, p }
    },
    onSuccess: (res) => {
      setItems(res.comparisons)
      setCaptured(res)
      for (const f of res.failed) toast(`${engineName(f.engine)}: ${f.message}`, 'warning')
    },
    onError: (err) => toast(err.message, 'danger'),
  })

  const retest = useMutation({
    mutationFn: async (baseline) => {
      const meta = metaOf(baseline)
      const baseB64 = await fetchStoredPng(baseline.fileId)
      const out = await runTest({ url: meta.url, engines: [baseline.browser], viewport: meta.viewport, fullPage: baseline.fullPage, observeMs: 500 })
      const r = out.results[0]
      if (!r?.ok || !r.screenshot) throw new Error(r?.error?.message ?? 'The page could not be captured')
      const result = await compareImages(baseB64, r.screenshot.base64, threshold)
      return {
        id: `base-${baseline.$id}`, title: `Baseline “${meta.name}” vs now`, result, url: meta.url, viewport: meta.viewport, fullPage: baseline.fullPage,
        a: { label: 'Baseline', engine: baseline.browser, b64: baseB64, row: baseline }, b: { label: 'Now', engine: baseline.browser, b64: r.screenshot.base64 },
      }
    },
    onSuccess: upsert,
    onError: (err) => toast(err.message, 'danger'),
  })

  const [busy, setBusy] = useState('')
  const guard = async (key, fn, okMsg) => {
    setBusy(key)
    try {
      await fn()
      toast(okMsg, 'success')
      refresh()
    } catch (err) {
      toast(err.message || 'Saving failed', 'danger')
    } finally {
      setBusy('')
    }
  }
  const onSave = (item) => guard(`save-${item.id}`, async () => {
    await saveComparison({ userId, url: item.url, a: item.a, b: item.b, result: item.result, threshold, viewport: item.viewport, fullPage: item.fullPage })
    setItems((l) => l.map((i) => (i.id === item.id ? { ...i, saved: true } : i)))
  }, 'Comparison saved')
  const onBaseline = (item, side) => guard(`base-${item.id}-${side.label}`, () =>
    saveBaseline({ userId, url: item.url, engine: side.engine, viewport: item.viewport, fullPage: item.fullPage, b64: side.b64, name: `${new URL(item.url).host} · ${side.label} · ${item.viewport.width}×${item.viewport.height}` }), 'Baseline saved')

  const viewSaved = async (c, shots) => {
    setBusy(`view-${c.$id}`)
    try {
      const info = JSON.parse(c.regions)
      const base = shots.get(c.baseScreenshotId)
      const head = shots.get(c.headScreenshotId)
      const [a, b, diff] = await Promise.all([fetchStoredPng(base.fileId), fetchStoredPng(head.fileId), fetchStoredPng(c.diffFileId)])
      upsert({
        id: `saved-${c.$id}`, saved: true, title: `Saved: ${engineName(base.browser)} vs ${engineName(head.browser)} · ${formatDateTime(c.$createdAt)}`,
        url: info.url, a: { label: metaOf(base).kind === 'baseline' ? 'Baseline' : engineName(base.browser), b64: a, row: base }, b: { label: engineName(head.browser), b64: b, row: head },
        result: { diffPercent: c.diffPercent, regions: info.regions, width: info.width, height: info.height, sizeMismatch: info.sizeMismatch, diff: { base64: diff } },
      })
    } catch (err) {
      toast(err.message, 'danger')
    } finally {
      setBusy('')
    }
  }

  const remove = useMutation({
    mutationFn: async (target) => {
      const shots = savedQ.data?.shots ?? new Map()
      if (target.kind === 'baseline') await deleteBaseline(target.row, savedQ.data?.comparisons ?? [], shots)
      else await deleteComparison(target.row, shots)
    },
    onSuccess: () => { toast('Deleted', 'success'); setItems([]); setPendingDelete(null); refresh() },
    onError: (err) => { toast(err.message, 'danger'); setPendingDelete(null) },
  })

  const submit = (e) => {
    e.preventDefault()
    const normalized = normalizeHttpUrl(url)
    if (!normalized) return setError('Enter a valid http:// or https:// URL')
    if (engines.length < 1) return setError('Select at least one browser engine')
    setError('')
    const [width, height] = size.split('x').map(Number)
    capture.mutate({ url: normalized, engines, reference: engines.includes(reference) ? reference : engines[0], viewport: { width, height }, fullPage, threshold })
  }
  const toggleEngine = (id) => setEngines((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const engineList = enginesQ.data?.engines ?? []
  const baselines = baselinesQ.data ?? []
  const saved = savedQ.data?.comparisons ?? []

  return (
    <>
      <PageHeader title="Visual comparison" description="Compare screenshots pixel by pixel: one page across browsers, or a page today against a saved baseline." />
      <Card className="p-5 sm:p-6">
        <form onSubmit={submit} noValidate className="space-y-5">
          <Input label="Website URL" icon={Globe} type="url" inputMode="url" placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)}
            error={error && /URL/.test(error) ? error : undefined} hint="Public http/https sites only. Local and private addresses are blocked." />
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Browser engines (pick two or more to compare browsers)</legend>
            {enginesQ.isPending ? <Skeleton className="h-12 rounded-xl" /> : enginesQ.isError ? (
              <p role="alert" className="text-sm text-danger">Cannot reach the Browzly backend: {enginesQ.error.message}</p>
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
          <div className="grid gap-4 md:grid-cols-3">
            <Select label="Viewport" value={size} onChange={(e) => setSize(e.target.value)}>
              {VIEWPORT_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label}>{g.sizes.map(([w, h]) => <option key={`${g.label}${w}${h}`} value={sizeValue(w, h)}>{w} × {h}</option>)}</optgroup>
              ))}
            </Select>
            <Select label="Reference engine" value={reference} onChange={(e) => setReference(e.target.value)}>
              {engines.map((id) => <option key={id} value={id}>{engineName(id)}</option>)}
            </Select>
            <div className="flex items-end"><label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={fullPage} onChange={(e) => setFullPage(e.target.checked)} /> Full page (up to 12,000 px)</label></div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm"><span className="mb-1.5 block font-medium">Colour sensitivity: {threshold.toFixed(2)} <span className="font-normal text-muted">(lower flags smaller colour changes)</span></span>
              <input type="range" min="0" max="1" step="0.05" value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className="w-full accent-[rgb(var(--accent))]" /></label>
            <label className="block text-sm"><span className="mb-1.5 block font-medium">Allowed difference: {tolerance}% of pixels</span>
              <input type="range" min="0" max="10" step="0.1" value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="w-full accent-[rgb(var(--accent))]" /></label>
          </div>
          {error && !/URL/.test(error) && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={capture.isPending} disabled={enginesQ.isError}><Play aria-hidden className="h-4 w-4" /> Capture and compare</Button>
            <p className="text-xs text-muted">Animations are paused and carets hidden before capture. Browsers always render fonts and edges slightly differently, so some difference between engines is normal. Playwright WebKit is not Safari.</p>
          </div>
        </form>
      </Card>

      <div className="mt-6 space-y-4" aria-live="polite">
        {(capture.isPending || retest.isPending) && <JobProgress />}
        {(capture.isPending || retest.isPending) && <div role="status" aria-label="Capturing screenshots"><Skeleton className="h-64 rounded-2xl" /></div>}
        {captured && captured.comparisons.length === 0 && !capture.isPending && (
          <Card className="p-5 text-sm text-muted">
            {captured.shots.length < 2 ? 'Only one browser produced a screenshot, so there is nothing to compare it with. Select two or more engines, or re-test against a baseline below.' : 'Nothing to compare.'}
            {captured.shots.map((s) => (
              <Button key={s.engine} className="ml-2" variant="ghost" size="sm" onClick={() => onBaseline({ id: 'cap', url: captured.p.url, viewport: captured.p.viewport, fullPage: captured.p.fullPage }, s)}><Bookmark aria-hidden className="h-4 w-4" /> Save {s.label} as baseline</Button>
            ))}
          </Card>
        )}
        {items.map((it) => <ComparisonCard key={it.id} item={it} tolerance={tolerance} onSave={onSave} onBaseline={onBaseline} busy={busy} />)}
        {!capture.isPending && items.length === 0 && !captured && (
          <EmptyState icon={GitCompare} title="No comparison yet" description="Capture a page in two browsers, or open a saved baseline below to see what changed." />
        )}
      </div>

      <h2 className="mb-3 mt-10 font-display text-lg font-semibold">Baselines</h2>
      {baselinesQ.isPending ? <Skeleton className="h-20 rounded-2xl" /> : baselinesQ.isError ? <ErrorState title="Could not load baselines" message={baselinesQ.error.message} onRetry={baselinesQ.refetch} /> : baselines.length === 0 ? (
        <Card className="p-5 text-sm text-muted">No baselines yet. After capturing, use “Save … as baseline” to keep a screenshot to compare against later.</Card>
      ) : (
        <ul className="space-y-2" aria-label="Baselines">
          {baselines.map((b) => {
            const m = metaOf(b)
            return (
              <li key={b.$id}>
                <Card className="flex flex-wrap items-center gap-3 p-4">
                  <div className="mr-auto min-w-0"><p className="break-words text-sm font-medium">{m.name}</p><p className="break-all text-xs text-muted">{m.url} · {engineName(b.browser)} · {b.width}×{b.height} · {formatDateTime(b.$createdAt)}</p></div>
                  <Button variant="secondary" size="sm" onClick={() => retest.mutate(b)} loading={retest.isPending && retest.variables?.$id === b.$id}><RefreshCw aria-hidden className="h-4 w-4" /> Re-test now</Button>
                  <Button variant="danger" size="sm" aria-label={`Delete baseline ${m.name}`} onClick={() => setPendingDelete({ kind: 'baseline', row: b, name: m.name })}><Trash2 aria-hidden className="h-4 w-4" /></Button>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      <h2 className="mb-3 mt-10 font-display text-lg font-semibold">Saved comparisons</h2>
      {savedQ.isPending ? <Skeleton className="h-20 rounded-2xl" /> : savedQ.isError ? <ErrorState title="Could not load saved comparisons" message={savedQ.error.message} onRetry={savedQ.refetch} /> : saved.length === 0 ? (
        <Card className="p-5 text-sm text-muted">Nothing saved yet.</Card>
      ) : (
        <ul className="space-y-2" aria-label="Saved comparisons">
          {saved.map((c) => {
            const base = savedQ.data.shots.get(c.baseScreenshotId)
            const head = savedQ.data.shots.get(c.headScreenshotId)
            const v = verdict(c.diffPercent, tolerance)
            return (
              <li key={c.$id}>
                <Card className="flex flex-wrap items-center gap-3 p-4">
                  <div className="mr-auto min-w-0"><p className="break-words text-sm font-medium">{base ? engineName(base.browser) : '?'} vs {head ? engineName(head.browser) : '?'} · {c.diffPercent}% differ</p><p className="text-xs text-muted">{formatDateTime(c.$createdAt)}</p></div>
                  <Badge tone={v.tone}>{v.label}</Badge>
                  <Button variant="secondary" size="sm" disabled={!base || !head} onClick={() => viewSaved(c, savedQ.data.shots)} loading={busy === `view-${c.$id}`}>View</Button>
                  <Button variant="danger" size="sm" aria-label="Delete saved comparison" onClick={() => setPendingDelete({ kind: 'comparison', row: c, name: 'this comparison' })}><Trash2 aria-hidden className="h-4 w-4" /></Button>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      <ConfirmDialog open={Boolean(pendingDelete)} onClose={() => setPendingDelete(null)} danger loading={remove.isPending} confirmLabel="Delete"
        title="Delete permanently?" message={pendingDelete?.kind === 'baseline' ? `Deleting ${pendingDelete?.name} also deletes its stored screenshot and any comparisons made with it. This cannot be undone.` : 'This deletes the stored screenshots and diff image. This cannot be undone.'}
        onConfirm={() => remove.mutate(pendingDelete)} />
    </>
  )
}
