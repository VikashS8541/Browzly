import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './Button'

/** Zero-based `page`. Renders nothing when everything fits on one page. */
export function Pagination({ page, pageSize, total, onChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (pages <= 1) return null
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-3">
      <p className="text-sm text-muted">Page {page + 1} of {pages} · {total} total</p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => onChange(page - 1)}>
          <ChevronLeft aria-hidden className="h-4 w-4" /> Previous
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= pages - 1} onClick={() => onChange(page + 1)}>
          Next <ChevronRight aria-hidden className="h-4 w-4" />
        </Button>
      </div>
    </nav>
  )
}
