import { useState } from 'react'
import { RefreshCw, RotateCw, X } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { VIEWPORT_GROUPS, VIEWPORT_MAX, VIEWPORT_MIN } from '../../lib/catalog'

const CUSTOM = 'custom'
const PRESETS = VIEWPORT_GROUPS.flatMap((g) => g.sizes.map(([w, h]) => `${w}x${h}`))

/** What is open, in which engine, plus the responsive controls (presets, custom size, rotate) and end/refresh. */
export function SessionBar({ session, busy, onResize, onRefresh, onEnd }) {
  const current = `${session.viewport.width}x${session.viewport.height}`
  const [custom, setCustom] = useState(false)
  const [w, setW] = useState(String(session.viewport.width))
  const [h, setH] = useState(String(session.viewport.height))
  const [error, setError] = useState('')

  const applyCustom = (e) => {
    e.preventDefault()
    const vp = { width: Number(w), height: Number(h) }
    if (![vp.width, vp.height].every((n) => Number.isInteger(n) && n >= VIEWPORT_MIN && n <= VIEWPORT_MAX)) {
      return setError(`Whole numbers from ${VIEWPORT_MIN} to ${VIEWPORT_MAX}`)
    }
    setError('')
    onResize(vp)
  }
  const selectValue = custom ? CUSTOM : PRESETS.includes(current) ? current : CUSTOM

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium" title={session.title}>{session.title || session.url}</p>
          <p className="truncate text-xs text-muted" title={session.url}>{session.url}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Badge tone="accent">{session.label} {session.browserVersion}</Badge>
            <Badge tone={session.status >= 400 ? 'warning' : 'success'}>HTTP {session.status}</Badge>
            {session.cssRules != null && <Badge tone="info">{session.cssRules} injected rule{session.cssRules === 1 ? '' : 's'}</Badge>}
            {session.blockedRequests?.length > 0 && <Badge tone="warning">{session.blockedRequests.length} blocked by Browzly</Badge>}
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={onRefresh} disabled={busy} aria-label="Refresh preview"><RefreshCw aria-hidden className="h-4 w-4" /> Refresh</Button>
          <Button variant="danger" size="sm" onClick={onEnd}><X aria-hidden className="h-4 w-4" /> End session</Button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <Select
          label="Viewport"
          className="w-48"
          value={selectValue}
          disabled={busy}
          onChange={(e) => {
            if (e.target.value === CUSTOM) return setCustom(true)
            setCustom(false)
            const [pw, ph] = e.target.value.split('x').map(Number)
            setW(String(pw)); setH(String(ph))
            onResize({ width: pw, height: ph })
          }}
        >
          {VIEWPORT_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.sizes.map(([pw, ph]) => <option key={`${g.label}${pw}${ph}`} value={`${pw}x${ph}`}>{pw} × {ph}</option>)}
            </optgroup>
          ))}
          <option value={CUSTOM}>Custom…</option>
        </Select>
        <Button variant="secondary" size="md" disabled={busy} onClick={() => onResize({ width: session.viewport.height, height: session.viewport.width })} aria-label="Rotate viewport">
          <RotateCw aria-hidden className="h-4 w-4" /> Rotate
        </Button>
        {selectValue === CUSTOM && (
          <form onSubmit={applyCustom} className="flex items-end gap-2" noValidate>
            <Input label="Width" inputMode="numeric" className="w-24" value={w} onChange={(e) => setW(e.target.value)} />
            <Input label="Height" inputMode="numeric" className="w-24" value={h} onChange={(e) => setH(e.target.value)} />
            <Button type="submit" variant="secondary" disabled={busy}>Apply</Button>
          </form>
        )}
        <span className="pb-2 text-xs text-muted">{session.viewport.width} × {session.viewport.height}</span>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </Card>
  )
}
