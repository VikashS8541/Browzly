import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Accessibility, Bug, CircleCheck, CircleX, FlaskConical, Gauge, Globe, Layers, Network, Paintbrush } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { StatCard } from '../../components/ui/StatCard'
import { Card, CardHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { SessionList } from '../history/SessionList'
import { relativeTime } from '../../lib/format'
import { useUserId } from '../projects/useProjects'
import { getDashboardData, RECENT_SESSIONS_SAMPLE } from './dashboardApi'
import { QuickStart } from './QuickStart'

const TrendChart = lazy(() => import('./TrendChart'))

function BrowserUsage({ usage }) {
  const max = Math.max(...usage.map((u) => u.count))
  return (
    <ul className="space-y-3 p-5">
      {usage.map((u) => (
        <li key={u.id}>
          <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{u.label}</span><span className="tabular-nums text-muted">{u.count}</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-line/15" aria-hidden>
            <div className="brand-gradient h-full rounded-full" style={{ width: `${(u.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

export default function DashboardPage() {
  const userId = useUserId()
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['dashboard', userId],
    queryFn: () => getDashboardData(userId),
    enabled: Boolean(userId),
  })

  const t = data?.totals
  const noSessions = data && t.sessions === 0
  const partial = data?.sampleIsPartial ? `From your latest ${RECENT_SESSIONS_SAMPLE} sessions` : undefined
  const stats = [
    { label: 'Websites tested', icon: Globe, value: data?.websites, hint: partial ?? 'Distinct sites' },
    { label: 'Test sessions', icon: Layers, value: t?.sessions, hint: `${t?.projects ?? 0} project${t?.projects === 1 ? '' : 's'}` },
    { label: 'Passed', icon: CircleCheck, value: t?.completed, hint: 'Completed sessions' },
    { label: 'Failed', icon: CircleX, value: t?.failed, hint: 'Sessions that errored' },
    { label: 'JavaScript errors', icon: Bug, value: t?.javascript, hint: 'Findings recorded' },
    { label: 'Network failures', icon: Network, value: t?.network, hint: 'Findings recorded' },
    { label: 'CSS / layout issues', icon: Paintbrush, value: t?.css, hint: 'Findings recorded' },
    { label: 'Accessibility findings', icon: Accessibility, value: t?.accessibility, hint: 'Automated checks only' },
    { label: 'Avg. load time', icon: Gauge, value: data?.avgLoadMs == null ? null : `${data.avgLoadMs} ms`, hint: 'Lab measurement' },
  ]

  return (
    <>
      <PageHeader title="Dashboard" description="An overview of your cross-browser testing activity." />
      <div className="space-y-6">
        <QuickStart />

        {isError ? (
          <ErrorState title="Could not load your dashboard" message={error.message} onRetry={refetch} />
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
              {stats.map((s) => <StatCard key={s.label} loading={isPending} {...s} hint={s.value == null && !isPending ? 'No data yet' : s.hint} />)}
            </div>

            {noSessions ? (
              <EmptyState
                icon={FlaskConical}
                title="No test sessions yet"
                description="Run your first test and recent activity, browser usage and trends will appear here, all computed from your saved results."
                action={<Button as={Link} to="/testing">Start your first test</Button>}
              />
            ) : (
              <div className="grid gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                  <CardHeader title="Testing trend" description="Sessions per day, last 14 days" />
                  <div className="p-5">
                    {isPending ? <Skeleton className="h-56" /> : (
                      <Suspense fallback={<Skeleton className="h-56" />}><TrendChart data={data.trend} /></Suspense>
                    )}
                  </div>
                </Card>
                <Card>
                  <CardHeader title="Browser usage" description="Sessions per engine" />
                  {isPending ? <div className="p-5"><Skeleton className="h-32" /></div> : <BrowserUsage usage={data.browserUsage} />}
                </Card>
              </div>
            )}

            {!isPending && !noSessions && (
              <section aria-labelledby="recent-activity">
                <h2 id="recent-activity" className="mb-3 font-display text-lg font-semibold">Recent activity</h2>
                <SessionList sessions={data.recentSessions} />
              </section>
            )}

            {!isPending && (
              <Card>
                <CardHeader
                  title="Recent projects"
                  action={<Button as={Link} to="/projects" variant="ghost" size="sm">All projects</Button>}
                />
                {data.recentProjects.length === 0 ? (
                  <p className="p-5 text-sm text-muted">No projects yet. <Link to="/projects" className="font-medium text-accent hover:underline">Create one</Link> to organise your tests.</p>
                ) : (
                  <ul className="divide-y divide-line/15 p-5 pt-3">
                    {data.recentProjects.map((p) => (
                      <li key={p.$id} className="flex items-center justify-between gap-3 py-2.5">
                        <Link to={`/projects/${p.$id}`} className="min-w-0 truncate text-sm font-medium hover:text-accent">{p.name}</Link>
                        <span className="shrink-0 text-xs text-muted">Updated {relativeTime(p.$updatedAt)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </>
        )}
      </div>
    </>
  )
}
