import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router-dom'
import { Globe, Play, Plus, Trash2 } from 'lucide-react'
import { Card, CardHeader } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorState } from '../../components/feedback/ErrorState'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { websiteSchema } from './schemas'
import { useBrowserConfigs, useProjectMutations, useWebsites } from './useProjects'

function AddWebsiteForm({ projectId }) {
  const { addWebsite } = useProjectMutations()
  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    resolver: zodResolver(websiteSchema),
    defaultValues: { url: '', label: '' },
  })
  const onSubmit = (values) => addWebsite.mutate({ projectId, ...values }, { onSuccess: () => reset() })
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-3 border-t border-line/20 p-5 sm:grid-cols-[1fr_180px_auto] sm:items-start">
      <Input aria-label="Website URL" type="url" placeholder="https://example.com" error={errors.url?.message} {...register('url')} />
      <Input aria-label="Label (optional)" placeholder="Label (optional)" error={errors.label?.message} {...register('label')} />
      <Button type="submit" className="h-11" loading={addWebsite.isPending}><Plus aria-hidden className="h-4 w-4" /> Add</Button>
    </form>
  )
}

export function WebsitesCard({ projectId }) {
  const { data, isPending, isError, error, refetch } = useWebsites(projectId)
  const { removeWebsite } = useProjectMutations()
  const [toRemove, setToRemove] = useState(null)
  // The project's first saved configuration is preselected on the Testing page (it can be changed there).
  const configId = useBrowserConfigs(projectId).data?.[0]?.$id

  return (
    <Card>
      <CardHeader title="Websites" description="URLs you test in this project." />
      <div className="p-5 pt-4">
        {isPending ? (
          <div className="space-y-2" role="status" aria-label="Loading websites"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
        ) : isError ? (
          <ErrorState title="Could not load websites" message={error.message} onRetry={refetch} />
        ) : data.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line/30 px-4 py-6 text-center text-sm text-muted">
            <Globe aria-hidden className="mx-auto mb-2 h-5 w-5" />
            No websites yet. Add the first URL below.
          </p>
        ) : (
          <ul className="divide-y divide-line/15">
            {data.map((w) => (
              <li key={w.$id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={w.url}>{w.label || w.url}</p>
                  {w.label && <p className="truncate text-xs text-muted">{w.url}</p>}
                </div>
                <Button as={Link} to={`/testing?url=${encodeURIComponent(w.url)}&project=${projectId}${configId ? `&config=${configId}` : ''}`} variant="secondary" size="sm">
                  <Play aria-hidden className="h-3.5 w-3.5" /> Test
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Remove ${w.label || w.url}`} onClick={() => setToRemove(w)} className="h-8 w-8 px-0">
                  <Trash2 aria-hidden className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <AddWebsiteForm projectId={projectId} />
      <ConfirmDialog
        open={Boolean(toRemove)}
        onClose={() => setToRemove(null)}
        title="Remove website?"
        message={`Remove ${toRemove?.url ?? ''} from this project? Past test sessions are kept.`}
        confirmLabel="Remove"
        danger
        loading={removeWebsite.isPending}
        onConfirm={() => removeWebsite.mutate({ id: toRemove.$id }, { onSuccess: () => setToRemove(null) })}
      />
    </Card>
  )
}
