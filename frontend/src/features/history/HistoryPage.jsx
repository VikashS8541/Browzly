import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { History, Search } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Pagination } from '../../components/ui/Pagination'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { SESSION_STATUSES } from '../../lib/catalog'
import { useToastStore } from '../../stores/toastStore'
import { listProjectOptions } from '../projects/projectsApi'
import { useUserId } from '../projects/useProjects'
import { SessionList } from './SessionList'
import { deleteSession, listSessions, SESSIONS_PAGE_SIZE } from './sessionsApi'

export default function HistoryPage() {
  const userId = useUserId()
  const [params, setParams] = useSearchParams()
  const projectId = params.get('project') ?? ''
  const status = SESSION_STATUSES.includes(params.get('status')) ? params.get('status') : 'all'
  const page = Math.max(0, Number(params.get('page')) || 0)
  const urlSearch = params.get('q') ?? ''
  const [text, setText] = useState(urlSearch)
  const debounced = useDebouncedValue(text)

  const update = (changes) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k))
    setParams(next, { replace: true })
  }
  useEffect(() => {
    if (debounced !== urlSearch) update({ q: debounced, page: '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])

  // Project names for the filter and the table.
  const projects = useQuery({ queryKey: ['projects', 'names', userId], queryFn: () => listProjectOptions(userId), enabled: Boolean(userId) })
  const projectNames = useMemo(() => Object.fromEntries((projects.data ?? []).map((p) => [p.$id, p.name])), [projects.data])

  const { data, isPending, isError, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ['history', userId, { projectId, status, urlSearch, page }],
    queryFn: () => listSessions({ userId, projectId: projectId || undefined, status, search: urlSearch, page }),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
  })
  const filtered = Boolean(projectId || urlSearch) || status !== 'all'

  const qc = useQueryClient()
  const toast = useToastStore((s) => s.push)
  const [toDelete, setToDelete] = useState(null)
  const remove = useMutation({
    mutationFn: (id) => deleteSession(id),
    onSuccess: () => {
      for (const key of ['history', 'dashboard', 'projects']) qc.invalidateQueries({ queryKey: [key] })
      toast('Test session deleted', 'success')
      setToDelete(null)
      if (page > 0 && data?.rows.length === 1) update({ page: page > 1 ? String(page - 1) : '' }) // do not stay on an emptied page
    },
    onError: (err) => toast(err.message || 'Could not delete the session', 'danger'),
  })

  return (
    <>
      <PageHeader title="Test history" description="Every test session you have run, newest first." />

      <div className="mb-6 grid gap-3 md:grid-cols-[1fr_200px_200px]">
        <Input icon={Search} type="search" aria-label="Search by URL" placeholder="Search by URL" value={text} onChange={(e) => setText(e.target.value)} />
        <Select aria-label="Filter by project" value={projectId} onChange={(e) => update({ project: e.target.value, page: '' })}>
          <option value="">All projects</option>
          {(projects.data ?? []).map((p) => <option key={p.$id} value={p.$id}>{p.name}</option>)}
        </Select>
        <Select aria-label="Filter by status" value={status} onChange={(e) => update({ status: e.target.value === 'all' ? '' : e.target.value, page: '' })}>
          <option value="all">All statuses</option>
          {SESSION_STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </Select>
      </div>

      {isPending ? (
        <div role="status" aria-label="Loading history" className="space-y-3"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-16 rounded-2xl" /></div>
      ) : isError ? (
        <ErrorState title="Could not load history" message={error.message} onRetry={refetch} />
      ) : data.rows.length === 0 ? (
        filtered ? (
          <EmptyState icon={Search} title="No matching sessions" description="Try different filters."
            action={<Button variant="secondary" onClick={() => { setText(''); setParams({}, { replace: true }) }}>Clear filters</Button>} />
        ) : (
          <EmptyState icon={History} title="No test sessions yet" description="Sessions you run will be saved here so you can reopen their results." />
        )
      ) : (
        <div className={isPlaceholderData ? 'opacity-60' : ''}>
          <SessionList sessions={data.rows} projectNames={projectNames} onDelete={setToDelete} />
          <Pagination page={page} pageSize={SESSIONS_PAGE_SIZE} total={data.total} onChange={(p) => update({ page: p ? String(p) : '' })} />
        </div>
      )}
      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => setToDelete(null)}
        title="Delete test session?"
        message={`Delete the test session for ${toDelete?.url ?? ''}? Its findings, screenshots, comparisons and saved reports are deleted too. This cannot be undone.`}
        confirmLabel="Delete"
        danger
        loading={remove.isPending}
        onConfirm={() => remove.mutate(toDelete.$id)}
      />
    </>
  )
}
