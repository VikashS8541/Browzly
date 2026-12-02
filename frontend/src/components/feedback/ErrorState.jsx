import { TriangleAlert, RefreshCw } from 'lucide-react'
import { Card } from '../ui/Card'
import { Button } from '../ui/Button'

export function ErrorState({ title = 'Something went wrong', message, onRetry }) {
  return (
    <Card role="alert" className="flex flex-col items-center px-6 py-10 text-center">
      <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-danger/15 text-danger">
        <TriangleAlert aria-hidden className="h-6 w-6" />
      </span>
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {message && <p className="mt-1.5 max-w-md text-sm text-muted">{message}</p>}
      {onRetry && (
        <Button variant="secondary" className="mt-5" onClick={onRetry}>
          <RefreshCw aria-hidden className="h-4 w-4" /> Try again
        </Button>
      )}
    </Card>
  )
}
