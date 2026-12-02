import { useRef } from 'react'
import { cn } from '../../lib/cn'

/**
 * Screenshot of the live page. Clicking maps the pointer to page (document) coordinates so the server can pick the
 * element there. The selected element is outlined using percentages, so it stays aligned at any display size.
 */
export function PreviewPane({ snapshot, selected, onPick, picking = true, busy, label = 'Page preview', className }) {
  const img = useRef(null)
  if (!snapshot) return null
  const { captured } = snapshot

  const click = (e) => {
    if (!picking || !onPick) return
    const r = img.current.getBoundingClientRect()
    const x = Math.round(((e.clientX - r.left) / r.width) * captured.width)
    const y = Math.round(((e.clientY - r.top) / r.height) * captured.height)
    onPick({ x: Math.max(0, x), y: Math.max(0, y) })
  }

  const rect = selected?.rect
  return (
    <div className={cn('relative overflow-auto rounded-xl border border-line/25 bg-surface/50', className)} aria-busy={busy || undefined}>
      <div className="relative mx-auto" style={{ maxWidth: captured.width }}>
        <img
          ref={img}
          src={`data:${snapshot.mime};base64,${snapshot.base64}`}
          alt={label}
          width={captured.width}
          height={captured.height}
          onClick={click}
          className={cn('block h-auto w-full select-none', picking && onPick && 'cursor-crosshair')}
          draggable={false}
        />
        {rect && rect.y < captured.height && (
          <div
            aria-hidden
            data-testid="selection-outline"
            className="pointer-events-none absolute border-2 border-accent bg-accent/15"
            style={{
              left: `${(rect.x / captured.width) * 100}%`,
              top: `${(rect.y / captured.height) * 100}%`,
              width: `${(rect.width / captured.width) * 100}%`,
              height: `${(Math.min(rect.height, captured.height - rect.y) / captured.height) * 100}%`,
            }}
          />
        )}
        {busy && <div className="absolute inset-0 grid place-items-center bg-bg/40 text-sm text-muted" role="status">Working…</div>}
      </div>
      {snapshot.truncated && <p className="p-2 text-center text-xs text-warning">Page is taller than 12,000 px: only the top is shown.</p>}
    </div>
  )
}
