import { X } from 'lucide-react'
import { useToastStore } from '../../stores/toastStore'
import { cn } from '../../lib/cn'

const tones = {
  success: 'border-success/40',
  danger: 'border-danger/50',
  info: 'border-info/40',
}

/** Announced politely to screen readers; errors use role=alert so they interrupt. */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts)
  const dismiss = useToastStore((s) => s.dismiss)
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-end gap-2 sm:inset-x-auto sm:right-6">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'danger' ? 'alert' : 'status'}
          className={cn('glass pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-surface px-4 py-3 text-sm shadow-pop animate-fade-up', tones[t.tone])}
        >
          <p className="min-w-0 flex-1">{t.message}</p>
          <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="text-muted hover:text-fg">
            <X aria-hidden className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  )
}
