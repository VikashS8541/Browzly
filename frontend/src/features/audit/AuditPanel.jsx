import { useRef, useState } from 'react'
import { JobProgress } from '../../components/JobProgress'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Globe, Play, Square } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { VIEWPORT_GROUPS } from '../../lib/catalog'
import { cn } from '../../lib/cn'
import { normalizeHttpUrl } from '../../lib/format'
import { useAuditStore } from '../../stores/auditStore'
import { useToastStore } from '../../stores/toastStore'
import { fetchEngines } from '../testing/testingApi'
import { useUserId } from '../projects/useProjects'
import { runAudit, saveAuditRun } from './auditApi'

/** Start a real audit (`checks` = which of accessibility / performance to run) and publish it as the latest audit. */
export function AuditPanel({ checks, cta, note }) {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToastStore((s) => s.push)
  const [params] = useSearchParams()
  const last = useAuditStore((s) => s.run)
  const [url, setUrl] = useState(params.get('url') ?? last?.url ?? '')
  const [selected, setSelected] = useState(['chromium'])
  const [size, setSize] = useState('1366x768')
  const [error, setError] = useState('')
  const abortRef = useRef(null)
  const enginesQ = useQuery({ queryKey: ['engines'], queryFn: fetchEngines, staleTime: 5 * 60 * 1000, retry: 1 })

  const run = useMutation({
    mutationFn: async (body) => {
      const ctrl = (abortRef.current = new AbortController())
      const startedAt = new Date()
      const out = await runAudit(body, ctrl.signal)
      let saved = { sessionId: null, findings: { saved: 0, dropped: 0 }, failed: false }
      try {
        saved = { ...(await saveAuditRun({ userId, out, startedAt })), failed: false }
      } catch {
        saved.failed = true
      }
      return { out, ...saved }
    },
    onSuccess: (res) => {
      useAuditStore.getState().setRun({ url: res.out.url, checks: res.out.checks, out: res.out, sessionId: res.sessionId, at: Date.now() })
      qc.invalidateQueries({ queryKey: ['history'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      if (res.failed) toast('The audit ran, but saving it to History failed.', 'warning')
      else if (res.findings.dropped) toast(`Saved the ${res.findings.saved} most severe findings (${res.findings.dropped} more were not saved).`, 'info')
    },
    onError: (err) => toast(err.name === 'AbortError' ? 'Audit cancelled' : err.message, err.name === 'AbortError' ? 'warning' : 'danger'),
  })

  const submit = (e) => {
    e.preventDefault()
    const normalized = normalizeHttpUrl(url)
    if (!normalized) return setError('Enter a valid http:// or https:// URL')
    if (!selected.length) return setError('Select at least one browser engine')
    setError('')
    const [width, height] = size.split('x').map(Number)
    run.mutate({ url: normalized, engines: selected, viewport: { width, height }, checks })
  }
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  return (
    <>
      <Card className="p-5 sm:p-6">
        <form onSubmit={submit} noValidate className="space-y-4">
          <Input label="Website URL" icon={Globe} type="url" inputMode="url" placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)}
            error={error && /URL/.test(error) ? error : undefined} hint="Public http/https sites only. Local and private addresses are blocked." />
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Browser engines</legend>
            {enginesQ.isPending ? <Skeleton className="h-12 rounded-xl" /> : enginesQ.isError ? (
              <p role="alert" className="text-sm text-danger">Cannot reach the Browzly backend: {enginesQ.error.message}</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {enginesQ.data.engines.map((e) => (
                  <label key={e.id} className={cn('flex items-center gap-2 rounded-xl border px-3 py-2 text-sm', e.available ? 'cursor-pointer border-line/30' : 'cursor-not-allowed border-line/15 opacity-60')}>
                    <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={selected.includes(e.id) && e.available} disabled={!e.available} onChange={() => toggle(e.id)} />
                    {e.label.replace(' (Playwright build)', '')}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <Select label="Viewport" value={size} onChange={(e) => setSize(e.target.value)} className="sm:max-w-xs">
            {VIEWPORT_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>{g.sizes.map(([w, h]) => <option key={`${g.label}${w}${h}`} value={`${w}x${h}`}>{w} × {h}</option>)}</optgroup>
            ))}
          </Select>
          {error && !/URL/.test(error) && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={run.isPending} disabled={enginesQ.isError}><Play aria-hidden className="h-4 w-4" /> {cta}</Button>
            {run.isPending && <Button variant="secondary" onClick={() => abortRef.current?.abort()}><Square aria-hidden className="h-4 w-4" /> Cancel</Button>}
            <p className="text-xs text-muted">{note}</p>
          </div>
        </form>
        {run.isPending && <JobProgress />}
      </Card>
      {run.isPending && <div role="status" aria-label="Running audit" className="mt-6 grid gap-4 md:grid-cols-3"><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-40 rounded-2xl" /></div>}
    </>
  )
}
