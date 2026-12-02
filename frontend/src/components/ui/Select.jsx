import { forwardRef, useId } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../../lib/cn'

export const fieldClass =
  'w-full rounded-xl border border-line/30 bg-surface/60 px-3.5 text-sm text-fg placeholder:text-muted/70 transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30'

/** Styled native <select>: keyboard and screen-reader behaviour comes from the platform. */
export const Select = forwardRef(function Select({ label, className, id, children, ...props }, ref) {
  const auto = useId()
  const selectId = id || auto
  return (
    <div className={className}>
      {label && <label htmlFor={selectId} className="mb-1.5 block text-sm font-medium">{label}</label>}
      <div className="relative">
        <select ref={ref} id={selectId} className={cn(fieldClass, 'h-11 appearance-none pr-9')} {...props}>
          {children}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      </div>
    </div>
  )
})

export const Textarea = forwardRef(function Textarea({ label, error, className, id, ...props }, ref) {
  const auto = useId()
  const areaId = id || auto
  return (
    <div className={className}>
      {label && <label htmlFor={areaId} className="mb-1.5 block text-sm font-medium">{label}</label>}
      <textarea
        ref={ref}
        id={areaId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${areaId}-error` : undefined}
        className={cn(fieldClass, 'min-h-24 py-2.5', error && 'border-danger')}
        {...props}
      />
      {error && <p id={`${areaId}-error`} role="alert" className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  )
})
