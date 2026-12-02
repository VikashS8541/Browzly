import { useState } from 'react'
import { AlertTriangle, ExternalLink, ImageOff } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'

const Row = ({ label, children }) => (
  <div className="flex justify-between gap-4 py-1.5 text-sm">
    <dt className="shrink-0 text-muted">{label}</dt>
    <dd className="min-w-0 break-all text-right font-medium">{children}</dd>
  </div>
)

const kb = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} kB`

/** One engine's real result: metadata, screenshot, redirects and collected errors. */
export function ResultCard({ result }) {
  const [zoom, setZoom] = useState(false)
  const r = result
  const tone = !r.ok ? 'danger' : r.status >= 400 ? 'warning' : 'success'

  return (
    <Card as="article" className="p-5" aria-label={`${r.label} result`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-lg font-semibold">{r.label}</h3>
        <Badge tone={tone}>{!r.ok ? 'Failed' : `HTTP ${r.status} ${r.statusText}`.trim()}</Badge>
      </div>

      {!r.ok ? (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-danger">
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          {r.error?.message || 'The test failed'}
        </p>
      ) : (
        <>
          {r.screenshot ? (
            <button
              type="button"
              onClick={() => setZoom(true)}
              className="mt-4 block max-h-72 w-full overflow-hidden rounded-xl border border-line/25 bg-surface/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              aria-label={`Open ${r.label} screenshot full size`}
            >
              <img src={`data:${r.screenshot.mime};base64,${r.screenshot.base64}`} alt={`${r.label} screenshot of ${r.finalUrl}`} className="w-full object-cover object-top" />
            </button>
          ) : (
            <div className="mt-4 grid h-32 place-items-center rounded-xl border border-dashed border-line/30 text-muted"><ImageOff aria-hidden className="h-5 w-5" /></div>
          )}
          {r.screenshot?.note && <p className="mt-2 text-xs text-warning">{r.screenshot.note}</p>}

          <dl className="mt-4 divide-y divide-line/15">
            <Row label="Title">{r.title || '—'}</Row>
            <Row label="Final URL"><a className="inline-flex items-center gap-1 text-accent hover:underline" href={r.finalUrl} target="_blank" rel="noreferrer noopener">{r.finalUrl}<ExternalLink aria-hidden className="h-3 w-3 shrink-0" /></a></Row>
            <Row label="Engine version">{r.browserVersion}</Row>
            <Row label="Viewport">{r.viewport.width} × {r.viewport.height}</Row>
            <Row label="Page load">{r.timing?.loadMs ? `${r.timing.loadMs} ms` : '—'}</Row>
            <Row label="Content type">{r.contentType || '—'}</Row>
            <Row label="Requests">{r.requestCount}{r.failedRequests.length ? ` (${r.failedRequests.length} failed)` : ''}</Row>
            <Row label="Screenshot">{r.screenshot ? `${kb(r.screenshot.bytes)} PNG${r.screenshot.fullPage ? ', full page' : ''}` : '—'}</Row>
            <Row label="Run time">{(r.durationMs / 1000).toFixed(1)} s</Row>
          </dl>

          {r.redirects.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-medium">Redirects ({r.redirects.length})</summary>
              <ol className="mt-2 space-y-1 text-muted">
                {r.redirects.map((x, i) => <li key={i} className="break-all">{x.status} → {x.url}</li>)}
              </ol>
            </details>
          )}
          {r.blockedRequests.length > 0 && (
            <details className="mt-3 text-sm" open>
              <summary className="cursor-pointer font-medium text-warning">Blocked by Browzly ({r.blockedRequests.length})</summary>
              <ul className="mt-2 space-y-1 text-muted">
                {r.blockedRequests.map((x, i) => <li key={i} className="break-all">{x.url} — {x.reason}</li>)}
              </ul>
            </details>
          )}
          {r.consoleErrors.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-medium">Console errors ({r.consoleErrors.length})</summary>
              <ul className="mt-2 space-y-1 font-mono text-xs text-muted">{r.consoleErrors.map((x, i) => <li key={i} className="break-all">{x}</li>)}</ul>
            </details>
          )}
          {r.failedRequests.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-medium">Failed requests ({r.failedRequests.length})</summary>
              <ul className="mt-2 space-y-1 text-xs text-muted">{r.failedRequests.map((x, i) => <li key={i} className="break-all">{x.error} — {x.url}</li>)}</ul>
            </details>
          )}
        </>
      )}

      {zoom && r.screenshot && (
        <Modal open onClose={() => setZoom(false)} title={`${r.label} screenshot`} size="xl">
          <img src={`data:${r.screenshot.mime};base64,${r.screenshot.base64}`} alt={`${r.label} screenshot of ${r.finalUrl}`} className="w-full rounded-lg" />
        </Modal>
      )}
    </Card>
  )
}
