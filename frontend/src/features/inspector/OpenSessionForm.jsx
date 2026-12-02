import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Globe, ScanSearch } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { VIEWPORT_GROUPS } from '../../lib/catalog'
import { normalizeHttpUrl } from '../../lib/format'
import { fetchEngines } from '../testing/testingApi'

/** Start a live inspector session: one real browser page you can inspect and restyle. */
export function OpenSessionForm({ onOpen, loading, initialUrl = '' }) {
  const [url, setUrl] = useState(initialUrl)
  const [engine, setEngine] = useState('chromium')
  const [size, setSize] = useState('1366x768')
  const [error, setError] = useState('')
  const engines = useQuery({ queryKey: ['engines'], queryFn: fetchEngines, staleTime: 5 * 60 * 1000, retry: 1 })

  const submit = (e) => {
    e.preventDefault()
    const normalized = normalizeHttpUrl(url)
    if (!normalized) return setError('Enter a valid http:// or https:// URL')
    setError('')
    const [width, height] = size.split('x').map(Number)
    onOpen({ url: normalized, engine, viewport: { width, height } })
  }

  return (
    <Card className="p-5 sm:p-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input label="Website URL" icon={Globe} type="url" inputMode="url" placeholder="https://example.com" value={url} onChange={(e) => setUrl(e.target.value)} error={error}
          hint="Opens one live page in a real browser on the Browzly server. Local and private addresses are blocked. Sessions expire after 5 minutes of inactivity." />
        <div className="grid gap-4 sm:grid-cols-2">
          {engines.isPending ? (
            <Skeleton className="h-16 rounded-xl" />
          ) : (
            <Select label="Browser engine" value={engine} onChange={(e) => setEngine(e.target.value)}>
              {(engines.data?.engines ?? []).map((e) => (
                <option key={e.id} value={e.id} disabled={!e.available}>{e.label}{e.available ? ` ${e.version}` : ' (not available)'}</option>
              ))}
              {engines.isError && <option value="chromium">Chromium</option>}
            </Select>
          )}
          <Select label="Viewport" value={size} onChange={(e) => setSize(e.target.value)}>
            {VIEWPORT_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.sizes.map(([w, h]) => <option key={`${g.label}${w}${h}`} value={`${w}x${h}`}>{w} × {h}</option>)}
              </optgroup>
            ))}
          </Select>
        </div>
        <Button type="submit" loading={loading}><ScanSearch aria-hidden className="h-4 w-4" /> Open page</Button>
      </form>
    </Card>
  )
}
