import { useState } from 'react'
import { JobProgress } from '../../components/JobProgress'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Globe, Play, Square } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { VIEWPORT_GROUPS } from '../../lib/catalog'
import { normalizeHttpUrl } from '../../lib/format'
import { useRunStore } from '../../stores/runStore'
import { fetchEngines } from '../testing/testingApi'
import { useRunTest } from '../testing/useRunTest'

const OBSERVE = [[0, 'Page load only'], [2000, 'Load + 2 s'], [5000, 'Load + 5 s'], [10000, 'Load + 10 s']]

/** Start a real run whose purpose is diagnostics (no screenshot), and publish it as the latest run. */
export function RunPanel({ cta = 'Run diagnostics' }) {
  const [params] = useSearchParams()
  const last = useRunStore((s) => s.run)
  const [url, setUrl] = useState(params.get('url') ?? last?.url ?? '')
  const [selected, setSelected] = useState(['chromium'])
  const [size, setSize] = useState('1366x768')
  const [observe, setObserve] = useState(2000)
  const [error, setError] = useState('')
  const engines = useQuery({ queryKey: ['engines'], queryFn: fetchEngines, staleTime: 5 * 60 * 1000, retry: 1 })
  const { run, cancel } = useRunTest()

  const submit = (e) => {
    e.preventDefault()
    const normalized = normalizeHttpUrl(url)
    if (!normalized) return setError('Enter a valid http:// or https:// URL')
    if (!selected.length) return setError('Select at least one browser engine')
    setError('')
    const [width, height] = size.split('x').map(Number)
    run.mutate({ body: { url: normalized, engines: selected, viewport: { width, height }, observeMs: observe, screenshot: false } })
  }
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  return (
    <Card className="p-5 sm:p-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input label="Website URL" icon={Globe} type="url" inputMode="url" placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)}
          error={error && /URL/.test(error) ? error : undefined} hint="Public http/https sites only. Local and private addresses are blocked." />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Browser engines</legend>
          {engines.isPending ? <Skeleton className="h-12 rounded-xl" /> : engines.isError ? (
            <p role="alert" className="text-sm text-danger">Cannot reach the Browzly backend: {engines.error.message}</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {engines.data.engines.map((e) => (
                <label key={e.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${e.available ? 'cursor-pointer border-line/30' : 'cursor-not-allowed border-line/15 opacity-60'}`}>
                  <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={selected.includes(e.id) && e.available} disabled={!e.available} onChange={() => toggle(e.id)} />
                  {e.label.replace(' (Playwright build)', '')}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Viewport" value={size} onChange={(e) => setSize(e.target.value)}>
            {VIEWPORT_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.sizes.map(([w, h]) => <option key={`${g.label}${w}${h}`} value={`${w}x${h}`}>{w} × {h}</option>)}
              </optgroup>
            ))}
          </Select>
          <Select label="Observe for" value={observe} onChange={(e) => setObserve(Number(e.target.value))}>
            {OBSERVE.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </Select>
        </div>
        {error && !/URL/.test(error) && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={run.isPending} disabled={engines.isError}><Play aria-hidden className="h-4 w-4" /> {cta}</Button>
          {run.isPending && <Button variant="secondary" onClick={cancel}><Square aria-hidden className="h-4 w-4" /> Cancel</Button>}
          <p className="text-xs text-muted">Every run is saved to Test history with its findings. Query strings are removed from saved findings.</p>
        </div>
        {run.isPending && <JobProgress />}
      </form>
    </Card>
  )
}
