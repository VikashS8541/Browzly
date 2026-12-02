import { useState } from 'react'
import { Inbox } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card, CardHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Input } from '../../components/ui/Input'
import { Skeleton } from '../../components/ui/Skeleton'
import { StatCard } from '../../components/ui/StatCard'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'

/** Development-only gallery (route is registered only when import.meta.env.DEV). */
export default function UiKitPage() {
  const [loading, setLoading] = useState(false)
  return (
    <>
      <PageHeader title="UI kit" description="Design-system reference. Visible in development builds only." />
      <div className="space-y-6">
        <Card>
          <CardHeader title="Buttons & badges" />
          <div className="flex flex-wrap items-center gap-3 p-5">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button loading={loading} onClick={() => { setLoading(true); setTimeout(() => setLoading(false), 1500) }}>
              Toggle loading
            </Button>
            {['neutral', 'accent', 'success', 'warning', 'danger', 'info'].map((t) => <Badge key={t} tone={t}>{t}</Badge>)}
          </div>
        </Card>
        <Card>
          <CardHeader title="Inputs" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Input label="Default" placeholder="https://example.com" hint="Helper text" />
            <Input label="With error" defaultValue="nope" error="Enter a valid URL" />
          </div>
        </Card>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Loaded" value={128} hint="Example only" />
          <StatCard label="Empty" hint="No data yet" />
          <StatCard label="Loading" loading />
        </div>
        <Card className="space-y-3 p-5"><Skeleton className="h-5 w-1/3" /><Skeleton /><Skeleton className="w-2/3" /></Card>
        <div className="grid gap-6 lg:grid-cols-2">
          <EmptyState icon={Inbox} title="Empty state" description="Shown when a list has no records." />
          <ErrorState message="The request could not be completed." onRetry={() => {}} />
        </div>
      </div>
    </>
  )
}
