import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'
import { Button } from './Button'

/**
 * Modal built on the native <dialog>: the browser provides the focus trap, Escape to close,
 * inert background and focus restoration. Children are mounted only while open so forms reset.
 */
export function Modal({ open, onClose, title, description, size = 'md', children }) {
  const ref = useRef(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()} // click on the backdrop
      className={cn(
        'glass m-auto w-[calc(100%-2rem)] rounded-2xl bg-surface p-0 text-fg shadow-pop backdrop:bg-black/55',
        { sm: 'max-w-sm', lg: 'max-w-2xl', xl: 'max-w-5xl' }[size] ?? 'max-w-lg',
      )}
    >
      {open && (
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 id={titleId} className="font-display text-lg font-semibold">{title}</h2>
              {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close dialog" className="-mr-2 -mt-1 h-8 w-8 px-0">
              <X aria-hidden className="h-4 w-4" />
            </Button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
