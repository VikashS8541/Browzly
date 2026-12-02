import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ArrowLeft, FolderX, Pencil, Trash2 } from 'lucide-react'
import { PageHeader } from '../../components/ui/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { formatDateTime } from '../../lib/format'
import { BrowserConfigsCard } from './BrowserConfigsCard'
import { ProjectFormDialog } from './ProjectFormDialog'
import { ProjectHistoryCard } from './ProjectHistoryCard'
import { WebsitesCard } from './WebsitesCard'
import { useProject, useProjectMutations } from './useProjects'

export default function ProjectDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: project, isPending, isError, error, refetch } = useProject(id)
  const { update, remove } = useProjectMutations()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const back = (
    <Button as={Link} to="/projects" variant="ghost" size="sm" className="mb-3 -ml-2">
      <ArrowLeft aria-hidden className="h-4 w-4" /> All projects
    </Button>
  )

  if (isPending) {
    return <div role="status" aria-label="Loading project">{back}<Skeleton className="h-9 w-72" /><Skeleton className="mt-6 h-64 rounded-2xl" /></div>
  }
  if (isError) {
    return (
      <>
        {back}
        {error.code === 404 || error.code === 401 ? (
          <EmptyState icon={FolderX} title="Project not found" description="It may have been deleted, or it belongs to another account." />
        ) : (
          <ErrorState title="Could not load project" message={error.message} onRetry={refetch} />
        )}
      </>
    )
  }

  const archived = project.status === 'archived'
  return (
    <>
      {back}
      <PageHeader
        title={project.name}
        description={project.description || `Created ${formatDateTime(project.$createdAt)}`}
        actions={
          <>
            {archived && <Badge tone="warning">Archived</Badge>}
            <Button variant="secondary" onClick={() => setEditing(true)}><Pencil aria-hidden className="h-4 w-4" /> Edit</Button>
            <Button
              variant="secondary"
              loading={update.isPending}
              onClick={() => update.mutate({ id: project.$id, status: archived ? 'active' : 'archived' })}
            >
              {archived ? <ArchiveRestore aria-hidden className="h-4 w-4" /> : <Archive aria-hidden className="h-4 w-4" />}
              {archived ? 'Restore' : 'Archive'}
            </Button>
            <Button variant="danger" onClick={() => setDeleting(true)}><Trash2 aria-hidden className="h-4 w-4" /> Delete</Button>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <WebsitesCard projectId={project.$id} />
        <BrowserConfigsCard projectId={project.$id} />
        <div className="lg:col-span-2"><ProjectHistoryCard projectId={project.$id} /></div>
      </div>

      <ProjectFormDialog open={editing} project={project} onClose={() => setEditing(false)} />
      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete this project?"
        message="This permanently deletes the project, its websites, browser configurations, CSS snippets and all of its test history. This cannot be undone."
        confirmLabel="Delete project"
        danger
        loading={remove.isPending}
        onConfirm={() => remove.mutate(project.$id, { onSuccess: () => navigate('/projects', { replace: true }) })}
      />
    </>
  )
}
