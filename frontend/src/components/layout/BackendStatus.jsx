import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../lib/api'
import { Badge } from '../ui/Badge'

/** Real status: polls the backend health endpoint. */
export function BackendStatus() {
  const { data, isPending, isError } = useQuery({
    queryKey: ['backend-health'],
    queryFn: ({ signal }) => apiFetch('/api/health', { signal, auth: false }),
    refetchInterval: 30_000,
    retry: false,
  })
  const tone = isPending ? 'neutral' : isError ? 'danger' : 'success'
  const label = isPending ? 'Checking backend' : isError ? 'Backend offline' : 'Backend online'
  return (
    <Badge tone={tone} className="hidden sm:inline-flex" title={data ? `Uptime ${Math.round(data.uptime)}s` : undefined}>
      <span aria-hidden className={`h-1.5 w-1.5 rounded-full bg-current ${isPending ? 'animate-pulse' : ''}`} />
      <span role="status">{label}</span>
    </Badge>
  )
}
