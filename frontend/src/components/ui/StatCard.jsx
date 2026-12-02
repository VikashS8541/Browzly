import { Card } from './Card'
import { Skeleton } from './Skeleton'

/** A null/undefined value renders an em dash: "no data yet", never an invented number. */
export function StatCard({ label, value, hint, icon: Icon, loading }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted">{label}</p>
        {Icon && (
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent/15 text-accent">
            <Icon aria-hidden className="h-4 w-4" />
          </span>
        )}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-20" />
      ) : (
        <p className="mt-2 font-display text-3xl font-semibold tabular-nums">{value ?? '—'}</p>
      )}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  )
}
