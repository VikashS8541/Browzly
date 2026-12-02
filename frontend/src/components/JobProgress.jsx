import { useJobStore } from '../stores/jobStore'

/** Live progress of the current test job: queue position while waiting, then a real progress bar from the server. */
export function JobProgress() {
  const job = useJobStore((s) => s.job)
  if (!job) return null
  const { done, total, message } = job.progress
  const queued = job.status === 'queued'
  const pct = total ? Math.round((done / total) * 100) : 0
  return (
    <div role="status" aria-label="Job progress" className="mt-4 rounded-xl border border-line/20 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span data-testid="job-message">{queued ? `Queued${job.position ? ` · position ${job.position}` : ''}` : message || 'Running'}</span>
        {!queued && <span className="text-xs text-muted" data-testid="job-count">{done} of {total} done</span>}
      </div>
      {!queued && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line/20" aria-hidden>
          <div className="h-full rounded-full bg-[rgb(var(--accent))] transition-[width]" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  )
}
