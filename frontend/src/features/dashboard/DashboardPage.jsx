import { Bug, CircleCheck, CircleX, Globe, Layers, Network, FlaskConical } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { StatCard } from '../../components/ui/StatCard'
import { Card, CardHeader } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { EmptyState } from '../../components/feedback/EmptyState'
import { QuickStart } from './QuickStart'

// Real data arrives in Phase 4 (Appwrite). Until then every metric is "no data", never a placeholder number.
const stats = [
  { label: 'Websites tested', icon: Globe },
  { label: 'Test sessions', icon: Layers },
  { label: 'Passed', icon: CircleCheck },
  { label: 'Failed', icon: CircleX },
  { label: 'JavaScript errors', icon: Bug },
  { label: 'Network failures', icon: Network },
]

const engines = [
  { name: 'Chromium', note: 'Chrome, Edge and Opera share this engine family', tone: 'neutral' },
  { name: 'Firefox', note: 'Gecko engine', tone: 'neutral' },
  { name: 'WebKit', note: 'Playwright build, not genuine Safari', tone: 'warning' },
]

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="An overview of your cross-browser testing activity." />
      <div className="space-y-6">
        <QuickStart />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          {stats.map((s) => <StatCard key={s.label} {...s} hint="No data yet" />)}
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <EmptyState
              icon={FlaskConical}
              title="No test sessions yet"
              description="Once you run a test, recent activity, browser usage and trends will appear here, all computed from your saved results."
            />
          </div>
          <Card>
            <CardHeader title="Local test engines" description="Engines the Playwright backend drives" />
            <ul className="space-y-3 p-5">
              {engines.map((e) => (
                <li key={e.name} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{e.name}</p>
                    <p className="text-xs text-muted">{e.note}</p>
                  </div>
                  <Badge tone={e.tone}>{e.tone === 'warning' ? 'Not Safari' : 'Supported'}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  )
}
