import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Eraser, Plus, Play } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { fieldClass } from '../../components/ui/Select'
import { cn } from '../../lib/cn'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useInspectorStore } from '../../stores/inspectorStore'
import { OpenSessionForm } from './OpenSessionForm'
import { PreviewPane } from './PreviewPane'
import { SessionBar } from './SessionBar'
import { SnippetsCard } from './SnippetsCard'
import { useInspector } from './useInspector'

const sameViewport = (a, b) => a && b && a.width === b.width && a.height === b.height

export default function PlaygroundPage() {
  const [params] = useSearchParams()
  const ins = useInspector()
  const { session, snapshot, baseline, css: applied } = ins
  const [text, setText] = useState(applied)
  const [live, setLive] = useState(false)
  const [view, setView] = useState('after')
  const [loadedId, setLoadedId] = useState(null)
  const [rules, setRules] = useState(null)
  const debounced = useDebouncedValue(text, 900)
  const lastApplied = useRef(applied)

  const apply = async (css) => {
    lastApplied.current = css
    try {
      const out = await ins.applyCss(css)
      setRules(out.rules)
      if (!css.trim()) useInspectorStore.getState().setBaseline(out.snapshot) // reset: the clean page is the new baseline
    } catch {
      /* the hook already showed the error */
    }
  }

  // Optional live mode: apply shortly after typing stops.
  useEffect(() => {
    if (live && session && debounced !== lastApplied.current) apply(debounced)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced, live, session?.id])

  const canCompare = baseline && snapshot && sameViewport(baseline.viewport, snapshot.viewport)
  const shown = view === 'before' && canCompare ? baseline : snapshot

  const insertRule = () => {
    if (!ins.selected) return
    setText((t) => `${t}${t && !t.endsWith('\n') ? '\n' : ''}${ins.selected.selector} {\n  \n}\n`)
  }

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      apply(text)
    }
  }

  return (
    <>
      <PageHeader title="CSS playground" description="Try CSS on a real page and see the result immediately. Changes live only in your inspector session; the website itself is never modified." />
      {!session ? (
        <OpenSessionForm loading={ins.open.isPending} initialUrl={params.get('url') ?? ''} onOpen={(p) => { setText(''); setRules(null); setLoadedId(null); ins.open.mutate(p) }} />
      ) : (
        <div className="space-y-4">
          <SessionBar session={session} busy={ins.busy} onResize={ins.resize} onRefresh={ins.refresh} onEnd={ins.end} />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div role="group" aria-label="Preview version" className="flex gap-1 rounded-xl bg-line/10 p-1">
                  {[['before', 'Before'], ['after', 'After']].map(([id, label]) => (
                    <button key={id} type="button" aria-pressed={view === id} disabled={id === 'before' && !canCompare}
                      onClick={() => setView(id)}
                      className={cn('rounded-lg px-3 py-1 text-sm font-medium transition disabled:opacity-40', view === id ? 'bg-surface shadow-sm' : 'text-muted hover:text-fg')}>
                      {label}
                    </button>
                  ))}
                </div>
                {!canCompare && <span className="text-xs text-muted">Before view is unavailable after resizing. Reset the CSS to capture a new baseline.</span>}
              </div>
              <PreviewPane snapshot={shown} selected={view === 'after' ? ins.selected : null} onPick={ins.pick} picking={view === 'after'} busy={ins.busy} className="max-h-[70vh]" label={`${view === 'before' ? 'Original' : 'Styled'} preview of ${session.url}`} />
              <p className="mt-2 text-xs text-muted">Click an element to select it, then insert a rule for it.</p>
            </div>

            <div className="min-w-0 space-y-4">
              <Card className="p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label htmlFor="css-editor" className="text-sm font-medium">CSS</label>
                  {rules != null && <Badge tone={rules > 0 ? 'success' : 'warning'}>{rules} rule{rules === 1 ? '' : 's'} applied</Badge>}
                </div>
                <textarea
                  id="css-editor"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={onKeyDown}
                  spellCheck={false}
                  rows={12}
                  placeholder={'/* Example */\nh1 { color: rebeccapurple; }'}
                  className={cn(fieldClass, 'h-auto min-h-56 resize-y py-2.5 font-mono text-xs leading-relaxed')}
                />
                {ins.selected && <p className="mt-2 break-all text-xs text-muted">Selected: <span className="font-mono">{ins.selected.selector}</span></p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button onClick={() => apply(text)} loading={ins.busy}><Play aria-hidden className="h-4 w-4" /> Apply</Button>
                  <Button variant="secondary" onClick={() => { setText(''); apply('') }} disabled={ins.busy}><Eraser aria-hidden className="h-4 w-4" /> Reset</Button>
                  <Button variant="ghost" onClick={insertRule} disabled={!ins.selected}><Plus aria-hidden className="h-4 w-4" /> Rule for selected</Button>
                </div>
                <label className="mt-3 flex items-center gap-2 text-xs text-muted">
                  <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={live} onChange={(e) => setLive(e.target.checked)} />
                  Apply automatically while typing
                </label>
                <p className="mt-2 text-xs text-muted">Ctrl/Cmd + Enter applies. A rule count of 0 means the browser found no valid rule in your CSS.</p>
              </Card>
              <SnippetsCard css={text} loadedId={loadedId} onLoadedChange={setLoadedId} onLoad={(s) => { setText(s.css); setLoadedId(s.$id) }} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
