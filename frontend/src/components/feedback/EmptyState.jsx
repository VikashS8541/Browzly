import { Card } from '../ui/Card'

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <Card className="flex flex-col items-center px-6 py-12 text-center">
      {Icon && (
        <span className="brand-gradient mb-4 grid h-14 w-14 place-items-center rounded-2xl text-white shadow-lg shadow-accent/25">
          <Icon aria-hidden className="h-7 w-7" />
        </span>
      )}
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {description && <p className="mt-1.5 max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </Card>
  )
}
