import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { FolderKanban, Plus, Search } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Pagination } from '../../components/ui/Pagination'
import { Skeleton } from '../../components/ui/Skeleton'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { ProjectCard } from './ProjectCard'
import { ProjectFormDialog } from './ProjectFormDialog'
import { useProjects } from './useProjects'
import { PROJECTS_PAGE_SIZE } from './projectsApi'

const STATUS_OPTIONS = [['all', 'All projects'], ['active', 'Active'], ['archived', 'Archived']]

export default function ProjectsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = STATUS_OPTIONS.some(([v]) => v === params.get('status')) ? params.get('status') : 'all'
  const page = Math.max(0, Number(params.get('page')) || 0)
  const urlSearch = params.get('q') ?? ''

  // Typing updates local state immediately; the URL/query follows after a short pause.
  const [text, setText] = useState(urlSearch)
  const debounced = useDebouncedValue(text)
  const [creating, setCreating] = useState(false)

  const update = (changes) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k))
    setParams(next, { replace: true })
  }
  useEffect(() => {
    if (debounced !== urlSearch) update({ q: debounced, page: '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])

  const { data, isPending, isError, error, refetch, isPlaceholderData } = useProjects({ search: urlSearch, status, page })
  const filtered = Boolean(urlSearch) || status !== 'all'

  return (
    <>
      <PageHeader
        title="Projects"
        description="Group websites, saved URLs and browser configurations."
        actions={<Button onClick={() => setCreating(true)}><Plus aria-hidden className="h-4 w-4" /> New project</Button>}
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_200px]">
        <Input icon={Search} type="search" aria-label="Search projects" placeholder="Search projects by name" value={text} onChange={(e) => setText(e.target.value)} />
        <Select aria-label="Filter by status" value={status} onChange={(e) => update({ status: e.target.value === 'all' ? '' : e.target.value, page: '' })}>
          {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </div>

      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading projects">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
        </div>
      ) : isError ? (
        <ErrorState title="Could not load projects" message={error.message} onRetry={refetch} />
      ) : data.rows.length === 0 ? (
        filtered ? (
          <EmptyState icon={Search} title="No matching projects" description="Try a different search or filter."
            action={<Button variant="secondary" onClick={() => { setText(''); setParams({}, { replace: true }) }}>Clear filters</Button>} />
        ) : (
          <EmptyState icon={FolderKanban} title="Create your first project"
            description="Projects keep your websites, browser configurations and test history together."
            action={<Button onClick={() => setCreating(true)}><Plus aria-hidden className="h-4 w-4" /> New project</Button>} />
        )
      ) : (
        <>
          <div className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${isPlaceholderData ? 'opacity-60' : ''}`}>
            {data.rows.map((p) => <ProjectCard key={p.$id} project={p} />)}
          </div>
          <Pagination page={page} pageSize={PROJECTS_PAGE_SIZE} total={data.total} onChange={(p) => update({ page: p ? String(p) : '' })} />
        </>
      )}

      <ProjectFormDialog open={creating} onClose={() => setCreating(false)} onSaved={(row) => navigate(`/projects/${row.$id}`)} />
    </>
  )
}
