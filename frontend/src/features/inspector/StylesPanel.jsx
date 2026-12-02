import { useState } from 'react'
import { Copy, Search } from 'lucide-react'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { useToastStore } from '../../stores/toastStore'
import { groupComputed, px } from './styleGroups'

function BoxModel({ box, rect }) {
  const [m, b, p] = [box.margin, box.border, box.padding]
  const cell = 'min-w-8 px-1 text-center text-[11px] tabular-nums'
  return (
    <figure aria-label="Box model" className="mx-auto w-full max-w-xs text-xs">
      <div className="rounded-lg border border-dashed border-warning/60 bg-warning/10 p-1.5">
        <div className="flex justify-between px-1 text-[10px] uppercase tracking-wide text-warning"><span>margin</span><span>{px(m[0])}</span></div>
        <div className="flex items-center gap-1">
          <span className={cell}>{px(m[3])}</span>
          <div className="flex-1 rounded-md border border-line/50 bg-line/10 p-1.5">
            <div className="flex justify-between px-1 text-[10px] uppercase tracking-wide text-muted"><span>border</span><span>{px(b[0])}</span></div>
            <div className="flex items-center gap-1">
              <span className={cell}>{px(b[3])}</span>
              <div className="flex-1 rounded-md border border-dashed border-success/60 bg-success/10 p-1.5">
                <div className="flex justify-between px-1 text-[10px] uppercase tracking-wide text-success"><span>padding</span><span>{px(p[0])}</span></div>
                <div className="flex items-center gap-1">
                  <span className={cell}>{px(p[3])}</span>
                  <div className="flex-1 rounded border border-info/60 bg-info/15 py-2 text-center text-[11px] tabular-nums">{rect.width} × {rect.height}</div>
                  <span className={cell}>{px(p[1])}</span>
                </div>
                <div className="px-1 text-center text-[10px] text-success">{px(p[2])}</div>
              </div>
              <span className={cell}>{px(b[1])}</span>
            </div>
            <div className="px-1 text-center text-[10px] text-muted">{px(b[2])}</div>
          </div>
          <span className={cell}>{px(m[1])}</span>
        </div>
        <div className="px-1 text-center text-[10px] text-warning">{px(m[2])}</div>
      </div>
    </figure>
  )
}

/** Details of the selected element: identity, attributes, box model and grouped computed styles. */
export function StylesPanel({ element }) {
  const [filter, setFilter] = useState('')
  const toast = useToastStore((s) => s.push)
  if (!element) {
    return <p className="rounded-xl border border-dashed border-line/30 p-6 text-center text-sm text-muted">Click an element in the preview, or pick one in the Elements tab, to see its computed styles.</p>
  }
  const groups = groupComputed(element.computed, filter)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(element.selector)
      toast('Selector copied', 'success')
    } catch {
      toast('Could not copy. Select the text manually.', 'warning')
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 break-all font-mono text-sm" data-testid="selector">{element.selector}</p>
          <Button variant="ghost" size="sm" onClick={copy} aria-label="Copy selector" className="h-8 w-8 shrink-0 px-0"><Copy aria-hidden className="h-4 w-4" /></Button>
        </div>
        <p className="mt-1 text-xs text-muted">{element.rect.width} × {element.rect.height} at ({element.rect.x}, {element.rect.y})</p>
        {element.text && <p className="mt-2 line-clamp-2 text-xs text-muted">“{element.text}”</p>}
      </div>

      <BoxModel box={element.box} rect={element.rect} />

      {element.attributes.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Attributes ({element.attributes.length})</summary>
          <dl className="mt-2 space-y-1 font-mono text-xs">
            {element.attributes.map(([k, v]) => <div key={k} className="break-all"><dt className="inline text-info">{k}</dt>=<dd className="inline text-muted">&quot;{v}&quot;</dd></div>)}
          </dl>
        </details>
      )}

      <Input icon={Search} type="search" aria-label="Filter computed styles" placeholder="Filter properties or values" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {groups.length === 0 ? (
        <p className="text-sm text-muted">No computed property matches “{filter}”.</p>
      ) : (
        groups.map((g) => (
          <details key={g.name} open={g.name === 'Layout' || Boolean(filter)} className="text-sm">
            <summary className="cursor-pointer font-medium">{g.name} ({g.rows.length})</summary>
            <dl className="mt-2 divide-y divide-line/10 font-mono text-xs">
              {g.rows.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-1">
                  <dt className="shrink-0 text-muted">{k}</dt>
                  <dd className="min-w-0 break-all text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))
      )}
    </div>
  )
}
