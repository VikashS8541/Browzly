import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '../../lib/cn'

const keyOf = (path) => path.join('.')

function Node({ node, path, depth, selectedKey, open, toggle, onSelect }) {
  const key = keyOf(path)
  const kids = node.ch ?? []
  const expandable = kids.length > 0
  const isOpen = open.has(key)
  const label = (
    <>
      <span className="text-accent">&lt;{node.t}</span>
      {node.i && <span className="text-info"> #{node.i}</span>}
      {node.c && <span className="text-success"> .{node.c.replace(/ /g, '.')}</span>}
      <span className="text-accent">&gt;</span>
      {node.x && <span className="ml-2 text-muted">{node.x}</span>}
      {node.more ? <span className="ml-2 text-warning">+{node.more} deeper</span> : null}
    </>
  )
  return (
    <li role="treeitem" aria-expanded={expandable ? isOpen : undefined} aria-selected={selectedKey === key}>
      <div className={cn('flex items-center rounded-md', selectedKey === key && 'bg-accent/15')} style={{ paddingLeft: depth * 12 }}>
        {expandable ? (
          <button type="button" aria-label={isOpen ? `Collapse ${node.t}` : `Expand ${node.t}`} onClick={() => toggle(key)} className="grid h-6 w-6 shrink-0 place-items-center text-muted hover:text-fg">
            <ChevronRight aria-hidden className={cn('h-3.5 w-3.5 transition', isOpen && 'rotate-90')} />
          </button>
        ) : (
          <span className="h-6 w-6 shrink-0" />
        )}
        <button type="button" onClick={() => onSelect(path)} className="min-w-0 flex-1 truncate py-0.5 text-left font-mono text-xs hover:bg-line/10 focus:outline-none focus-visible:ring-1 focus-visible:ring-accent">
          {label}
        </button>
      </div>
      {expandable && isOpen && (
        <ul role="group">
          {kids.map((k) => <Node key={k.k} node={k} path={[...path, k.k]} depth={depth + 1} selectedKey={selectedKey} open={open} toggle={toggle} onSelect={onSelect} />)}
        </ul>
      )}
    </li>
  )
}

/** Collapsible DOM tree. Paths are child indexes from <html>; the selected element's ancestors are opened automatically. */
export function DomTree({ dom, selectedPath, onSelect }) {
  const selectedKey = selectedPath ? keyOf(selectedPath) : null
  const [open, setOpen] = useState(() => new Set(['', '0', '1']))
  // Reveal the selected element by opening its ancestors once per selection (adjusting state while rendering, as React
  // recommends for state derived from props); the user can still collapse them afterwards.
  const [revealed, setRevealed] = useState(null)
  if (selectedKey !== revealed) {
    setRevealed(selectedKey)
    if (selectedPath) {
      const next = new Set(open)
      for (let i = 0; i < selectedPath.length; i += 1) next.add(keyOf(selectedPath.slice(0, i)))
      setOpen(next)
    }
  }

  const toggle = (key) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  if (!dom) return null
  return (
    <div>
      <ul role="tree" aria-label="DOM tree" className="max-h-[60vh] overflow-auto pr-1">
        <Node node={dom.root} path={[]} depth={0} selectedKey={selectedKey} open={open} toggle={toggle} onSelect={onSelect} />
      </ul>
      {dom.truncated && <p className="mt-2 text-xs text-warning">Large page: the tree shows the first {dom.nodes} elements.</p>}
    </div>
  )
}
