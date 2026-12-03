import { useState } from 'react'
import { JobProgress } from '../../components/JobProgress'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Globe, Play, Square } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorState } from '../../components/feedback/ErrorState'
import { ENGINES, VIEWPORT_GROUPS, VIEWPORT_MAX, VIEWPORT_MIN } from '../../lib/catalog'
import { normalizeHttpUrl, safeJson } from '../../lib/format'
import { listBrowserConfigs, listProjectOptions } from '../projects/projectsApi'
import { useUserId } from '../projects/useProjects'
import { ResultCard } from './ResultCard'
import { fetchEngines } from './testingApi'
import { useRunTest } from './useRunTest'

const CUSTOM = 'custom'
const sizeValue = (w, h) => `${w}x${h}`
const isPreset = (value) => VIEWPORT_GROUPS.some((g) => g.sizes.some(([w, h]) => sizeValue(w, h) === value))

export default function TestingPage() {
  const userId = useUserId()
  const [params] = useSearchParams()
  const [url, setUrl] = useState(params.get('url') ?? '')
  const [projectId, setProjectId] = useState(params.get('project') ?? '')
  const [selected, setSelected] = useState(['chromium'])
  const [size, setSize] = useState(sizeValue(1366, 768))
  const [custom, setCustom] = useState({ width: '1280', height: '720' })
  const [fullPage, setFullPage] = useState(false)
  const [urlError, setUrlError] = useState('')
  const [configId, setConfigId] = useState(params.get('config') ?? '')
  const [configApplied, setConfigApplied] = useState(false)
  const [output, setOutput] = useState(null)

  const engines = useQuery({ queryKey: ['engines'], queryFn: fetchEngines, staleTime: 5 * 60 * 1000, retry: 1 })
  const projects = useQuery({ queryKey: ['projects', 'names', userId], queryFn: () => listProjectOptions(userId), enabled: Boolean(userId) })

  // Saved browser configurations of the chosen project; picking one fills in its browsers and viewport.
  const configs = useQuery({ queryKey: ['projects', 'configs', projectId], queryFn: () => listBrowserConfigs(projectId), enabled: Boolean(projectId) })
  const savedConfigs = configs.data ?? []

  const applyConfig = (c) => {
    const cfg = safeJson(c.config, {})
    const engineIds = (cfg.browsers ?? []).filter((id) => ENGINES.some((e) => e.id === id))
    if (engineIds.length) setSelected(engineIds)
    const { width, height } = cfg.viewport ?? {}
    if (Number.isInteger(width) && Number.isInteger(height)) {
      if (isPreset(sizeValue(width, height))) setSize(sizeValue(width, height))
      else {
        setSize(CUSTOM)
        setCustom({ width: String(width), height: String(height) })
      }
    }
  }
  // Arriving from a project's "Test" button (?config=...): apply that configuration once, as soon as it has loaded.
  if (!configApplied && configId && configs.data) {
    setConfigApplied(true)
    const c = configs.data.find((x) => x.$id === configId)
    if (c) applyConfig(c)
  }

  const { run, cancel } = useRunTest({ onResult: (res) => setOutput(res.out) })

  const viewport = () => {
    if (size !== CUSTOM) {
      const [width, height] = size.split('x').map(Number)
      return { width, height }
    }
    return { width: Number(custom.width), height: Number(custom.height) }
  }

  const onSubmit = (e) => {
    e.preventDefault()
    const normalized = normalizeHttpUrl(url)
    if (!normalized) return setUrlError('Enter a valid http:// or https:// URL')
    const vp = viewport()
    if (![vp.width, vp.height].every((n) => Number.isInteger(n) && n >= VIEWPORT_MIN && n <= VIEWPORT_MAX)) {
      return setUrlError(`Viewport width and height must be whole numbers between ${VIEWPORT_MIN} and ${VIEWPORT_MAX}`)
    }
    if (!selected.length) return setUrlError('Select at least one browser engine')
    setUrlError('')
    setOutput(null)
    run.mutate({ body: { url: normalized, engines: selected, viewport: vp, fullPage, observeMs: 1000 }, projectId })
  }

  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const engineList = engines.data?.engines ?? []

  return (
    <>
      <PageHeader title="Browser testing" description="Load a public website in real Playwright browsers and capture what actually happens." />

      <Card className="p-5 sm:p-6">
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          <Input
            label="Website URL"
            icon={Globe}
            type="url"
            inputMode="url"
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            error={urlError && urlError.toLowerCase().includes('url') ? urlError : undefined}
            hint="Public http/https sites only. Local and private addresses are blocked."
          />

          <fieldset>
            <legend className="mb-2 text-sm font-medium">Browser engines</legend>
            {engines.isPending ? (
              <Skeleton className="h-16 rounded-xl" />
            ) : engines.isError ? (
              <p role="alert" className="text-sm text-danger">Cannot reach the Browzly backend to check which engines are installed: {engines.error.message}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {engineList.map((e) => (
                  <label key={e.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${e.available ? 'border-line/30 hover:border-accent/60' : 'cursor-not-allowed border-line/15 opacity-60'}`}>
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 accent-[rgb(var(--accent))]"
                      checked={selected.includes(e.id) && e.available}
                      disabled={!e.available}
                      onChange={() => toggle(e.id)}
                    />
                    <span className="min-w-0">
                      <span className="block font-medium">{e.label}</span>
                      <span className="block text-xs text-muted">{e.available ? `Version ${e.version}` : `Not available: ${e.error}`}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <div className="grid gap-4 md:grid-cols-2">
            <Select label="Viewport" value={size} onChange={(e) => setSize(e.target.value)}>
              {VIEWPORT_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.sizes.map(([w, h]) => <option key={`${g.label}${w}${h}`} value={sizeValue(w, h)}>{w} × {h}</option>)}
                </optgroup>
              ))}
              <option value={CUSTOM}>Custom size…</option>
            </Select>
            <Select label="Project (optional)" value={projectId} onChange={(e) => { setProjectId(e.target.value); setConfigId(''); setConfigApplied(true) }}>
              <option value="">No project</option>
              {(projects.data ?? []).map((p) => <option key={p.$id} value={p.$id}>{p.name}</option>)}
            </Select>
            {projectId && savedConfigs.length > 0 && (
              <Select
                label="Saved configuration"
                value={configId}
                onChange={(e) => {
                  setConfigId(e.target.value)
                  setConfigApplied(true)
                  const c = savedConfigs.find((x) => x.$id === e.target.value)
                  if (c) applyConfig(c)
                }}
              >
                <option value="">Current settings</option>
                {savedConfigs.map((c) => <option key={c.$id} value={c.$id}>{c.name}</option>)}
              </Select>
            )}
          </div>

          {size === CUSTOM && (
            <div className="grid grid-cols-2 gap-4">
              <Input label="Width (px)" inputMode="numeric" value={custom.width} onChange={(e) => setCustom({ ...custom, width: e.target.value })} />
              <Input label="Height (px)" inputMode="numeric" value={custom.height} onChange={(e) => setCustom({ ...custom, height: e.target.value })} />
            </div>
          )}

          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={fullPage} onChange={(e) => setFullPage(e.target.checked)} />
            Capture the full page height (up to 12,000 px)
          </label>

          {urlError && !urlError.toLowerCase().includes('url') && <p role="alert" className="text-sm text-danger">{urlError}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={run.isPending} disabled={engines.isError}>
              <Play aria-hidden className="h-4 w-4" /> Run test
            </Button>
            {run.isPending && (
              <Button variant="secondary" onClick={cancel}>
                <Square aria-hidden className="h-4 w-4" /> Cancel
              </Button>
            )}
            <p className="text-xs text-muted">Playwright WebKit is a WebKit build, not Safari. Results are saved to Test history; screenshots are shown here and not stored yet.</p>
          </div>
        </form>
      </Card>

      <div className="mt-6" aria-live="polite">
        {run.isPending && <JobProgress />}
        {run.isPending && <div role="status" aria-label="Running test" className="grid gap-4 md:grid-cols-2"><Skeleton className="h-72 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>}
        {run.isError && <ErrorState title="The test could not run" message={run.error.message} />}
        {output && (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
              <Badge tone="accent">{output.results.filter((r) => r.ok).length}/{output.results.length} loaded</Badge>
              <span>Ran on {output.host.platform} {output.host.arch} (the Browzly server, not your device)</span>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {output.results.map((r) => <ResultCard key={r.engine} result={r} />)}
            </div>
          </>
        )}
      </div>
    </>
  )
}
