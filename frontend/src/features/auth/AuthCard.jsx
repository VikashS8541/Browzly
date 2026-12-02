import { Card } from '../../components/ui/Card'

export function AuthCard({ title, description, children, footer }) {
  return (
    <Card className="p-6 sm:p-8">
      <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1.5 text-sm text-muted">{description}</p>}
      <div className="mt-6">{children}</div>
      {footer && <div className="mt-6 border-t border-line/20 pt-5 text-center text-sm text-muted">{footer}</div>}
    </Card>
  )
}

/** Inline form-level message (errors use role=alert so screen readers announce them). */
export function FormMessage({ tone = 'danger', children }) {
  if (!children) return null
  const styles = tone === 'danger' ? 'bg-danger/10 text-danger' : tone === 'success' ? 'bg-success/10 text-success' : 'bg-info/10 text-info'
  return (
    <p role={tone === 'danger' ? 'alert' : 'status'} className={`mb-4 rounded-xl px-3.5 py-2.5 text-sm ${styles}`}>
      {children}
    </p>
  )
}
