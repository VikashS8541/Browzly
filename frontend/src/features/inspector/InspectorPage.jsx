import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card } from '../../components/ui/Card'
import { cn } from '../../lib/cn'
import { DomTree } from './DomTree'
import { OpenSessionForm } from './OpenSessionForm'
import { PreviewPane } from './PreviewPane'
import { SessionBar } from './SessionBar'
import { StylesPanel } from './StylesPanel'
import { useInspector } from './useInspector'

const TABS = [['styles', 'Styles'], ['elements', 'Elements']]

export default function InspectorPage() {
  const [params] = useSearchParams()
  const ins = useInspector()
  const [tab, setTab] = useState('styles')
  const { session, dom } = ins

  // The tree is loaded on demand, not on every screenshot.
  useEffect(() => {
    if (session && tab === 'elements' && !dom) ins.loadDom()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, tab, dom])

  return (
    <>
      <PageHeader title="Live inspector" description="Open a page in a real browser, click any element, and read its DOM position, box model and computed styles." />
      {!session ? (
        <OpenSessionForm loading={ins.open.isPending} initialUrl={params.get('url') ?? ''} onOpen={(p) => ins.open.mutate(p)} />
      ) : (
        <div className="space-y-4">
          <SessionBar session={session} busy={ins.busy} onResize={ins.resize} onRefresh={ins.refresh} onEnd={ins.end} />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
            <div className="min-w-0">
              <PreviewPane snapshot={ins.snapshot} selected={ins.selected} onPick={ins.pick} busy={ins.busy} className="max-h-[75vh]" label={`Live preview of ${session.url}`} />
              <p className="mt-2 text-xs text-muted">Click the preview to select an element. The preview is a screenshot of the real page; use Refresh after the page changes on its own.</p>
            </div>
            <Card className="min-w-0 p-4 xl:max-h-[75vh] xl:overflow-auto">
              <div role="tablist" aria-label="Inspector panels" className="mb-4 flex gap-1 rounded-xl bg-line/10 p-1">
                {TABS.map(([id, label]) => (
                  <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
                    className={cn('flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition', tab === id ? 'bg-surface shadow-sm' : 'text-muted hover:text-fg')}>
                    {label}
                  </button>
                ))}
              </div>
              {tab === 'styles' ? (
                <StylesPanel element={ins.selected} />
              ) : dom ? (
                <DomTree dom={dom} selectedPath={ins.selected?.path} onSelect={ins.selectPath} />
              ) : (
                <p role="status" className="text-sm text-muted">Loading the DOM tree…</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  )
}
