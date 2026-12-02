import { useMemo, useState } from 'react'
import { cn } from '../../lib/cn'
import { Badge } from '../../components/ui/Badge'
import { pngSize } from './visualApi'

const MODES = [['side', 'Side by side'], ['overlay', 'Overlay slider'], ['diff', 'Differences']]
const src = (b64) => `data:image/png;base64,${b64}`

/**
 * Shows two screenshots and their pixel difference. `a` and `b` are { label, b64 }; `result` is the backend comparison.
 * Overlay places both images at the same scale (relative to the larger canvas) so a size mismatch is visible, not hidden.
 */
export function DiffViewer({ a, b, result }) {
  const [mode, setMode] = useState('diff')
  const [pos, setPos] = useState(50)
  const [active, setActive] = useState(null)
  const sizeA = useMemo(() => pngSize(a.b64) ?? { width: result.width, height: result.height }, [a.b64, result])
  const sizeB = useMemo(() => pngSize(b.b64) ?? { width: result.width, height: result.height }, [b.b64, result])
  const pct = (n, total) => `${(n / total) * 100}%`
  const place = (size) => ({ width: pct(size.width, result.width) })

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="View mode">
        {MODES.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}
            className={cn('rounded-full border px-3 py-1 text-xs', mode === id ? 'border-accent bg-accent/15 text-accent' : 'border-line/30 text-muted hover:border-accent/60')}>{label}</button>
        ))}
      </div>

      {mode === 'side' && (
        <div className="grid gap-3 md:grid-cols-2">
          {[a, b].map((s) => (
            <figure key={s.label} className="min-w-0">
              <figcaption className="mb-1 text-xs font-medium text-muted">{s.label}</figcaption>
              <div className="max-h-[70vh] overflow-auto rounded-lg border border-line/20"><img src={src(s.b64)} alt={`Screenshot: ${s.label}`} className="block w-full" /></div>
            </figure>
          ))}
        </div>
      )}

      {mode === 'overlay' && (
        <div>
          <div className="max-h-[70vh] overflow-auto rounded-lg border border-line/20">
            <div className="relative w-full" style={{ aspectRatio: `${result.width} / ${result.height}` }}>
              <img src={src(a.b64)} alt={`Screenshot: ${a.label}`} className="absolute left-0 top-0 block" style={place(sizeA)} />
              <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
                <img src={src(b.b64)} alt={`Screenshot: ${b.label}`} className="absolute left-0 top-0 block" style={place(sizeB)} />
              </div>
              <span aria-hidden className="absolute top-0 h-full w-0.5 bg-accent" style={{ left: `${pos}%` }} />
            </div>
          </div>
          <label className="mt-3 flex items-center gap-3 text-sm">
            <span className="whitespace-nowrap text-xs text-muted">Left: {b.label}</span>
            <input type="range" min="0" max="100" value={pos} onChange={(e) => setPos(Number(e.target.value))} aria-label="Overlay position" className="w-full accent-[rgb(var(--accent))]" />
            <span className="whitespace-nowrap text-xs text-muted">Right: {a.label}</span>
          </label>
        </div>
      )}

      {mode === 'diff' && (
        <div className="max-h-[70vh] overflow-auto rounded-lg border border-line/20">
          <div className="relative w-full" style={{ aspectRatio: `${result.width} / ${result.height}` }}>
            <img src={src(result.diff.base64)} alt="Pixel differences, changed pixels in red" className="absolute inset-0 block h-full w-full" />
            {result.regions.map((r, i) => (
              <span key={i} data-testid={`region-box-${i}`} aria-hidden
                className={cn('absolute border-2', active === i ? 'border-accent bg-accent/20' : 'border-warning/80')}
                style={{ left: pct(r.x, result.width), top: pct(r.y, result.height), width: pct(r.width, result.width), height: pct(r.height, result.height) }} />
            ))}
          </div>
        </div>
      )}

      {result.sizeMismatch && (
        <p role="status" className="mt-3 text-sm text-warning">
          The screenshots differ in size ({result.sizeMismatch.a.width}×{result.sizeMismatch.a.height} vs {result.sizeMismatch.b.width}×{result.sizeMismatch.b.height}). Area that exists in only one of them is counted as changed and shown in red.
        </p>
      )}

      {result.regions.length > 0 && (
        <div className="mt-4">
          <h4 className="mb-2 text-sm font-medium">Changed regions ({result.regions.length}{result.regions.length === 20 ? '+' : ''})</h4>
          <ul className="flex flex-wrap gap-2">
            {result.regions.map((r, i) => (
              <li key={i}>
                <button type="button" onClick={() => { setActive(i === active ? null : i); setMode('diff') }} aria-pressed={active === i}
                  className={cn('rounded-lg border px-2.5 py-1 text-left text-xs', active === i ? 'border-accent bg-accent/15' : 'border-line/30 hover:border-accent/60')}>
                  <span className="font-mono">{r.width}×{r.height}</span> at {r.x},{r.y} <Badge className="ml-1">{r.diffPixels.toLocaleString()} px</Badge>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
