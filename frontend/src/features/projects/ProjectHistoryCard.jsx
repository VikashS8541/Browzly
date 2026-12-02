import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { History } from 'lucide-react'
import { Card, CardHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorState } from '../../components/feedback/ErrorState'
import { SessionList } from '../history/SessionList'
import { listSessions } from '../history/sessionsApi'
import { useUserId } from './useProjects'

const RECENT = 5

export function ProjectHistoryCard({ projectId }) {
  const userId = useUserId()
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['projects', 'sessions', projectId],
    queryFn: () => listSessions({ userId, projectId, pageSize: RECENT }),
  })
  return (
    <Card>
      <CardHeader
        title="Recent test sessions"
        action={data?.total > RECENT && <Button as={Link} to={`/history?project=${projectId}`} variant="ghost" size="sm">View all ({data.total})</Button>}
      />
      <div className="p-5 pt-4">
        {isPending ? (
          <div role="status" aria-label="Loading history"><Skeleton className="h-20" /></div>
        ) : isError ? (
          <ErrorState title="Could not load history" message={error.message} onRetry={refetch} />
        ) : data.rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line/30 px-4 py-6 text-center text-sm text-muted">
            <History aria-hidden className="mx-auto mb-2 h-5 w-5" />
            No test sessions yet. Use the Test button next to a website to start one.
          </p>
        ) : (
          <SessionList sessions={data.rows} />
        )}
      </div>
    </Card>
  )
}
