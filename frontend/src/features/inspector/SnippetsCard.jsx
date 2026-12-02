import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Save, Trash2 } from 'lucide-react'
import { Card, CardHeader } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { Skeleton } from '../../components/ui/Skeleton'
import { formatDateTime } from '../../lib/format'
import { useToastStore } from '../../stores/toastStore'
import { useUserId } from '../projects/useProjects'
import { createSnippet, deleteSnippet, listSnippets, MAX_SNIPPET_CSS, updateSnippet } from './snippetsApi'

/** Save, reload, update and delete CSS experiments (stored in the user's own Appwrite rows). */
export function SnippetsCard({ css, onLoad, loadedId, onLoadedChange }) {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToastStore((s) => s.push)
  const [name, setName] = useState('')
  const [toDelete, setToDelete] = useState(null)
  const list = useQuery({ queryKey: ['snippets', userId], queryFn: () => listSnippets(userId), enabled: Boolean(userId) })
  const refresh = () => qc.invalidateQueries({ queryKey: ['snippets'] })
  const loaded = list.data?.find((s) => s.$id === loadedId)

  const save = useMutation({
    mutationFn: async () => {
      if (!css.trim()) throw new Error('Write some CSS first')
      if (css.length > MAX_SNIPPET_CSS) throw new Error(`Saved experiments are limited to ${MAX_SNIPPET_CSS.toLocaleString()} characters`)
      if (loaded) return updateSnippet(loaded.$id, { name: name.trim() || loaded.name, css })
      if (!name.trim()) throw new Error('Give the experiment a name')
      return createSnippet({ userId, name, css })
    },
    onSuccess: (row) => {
      toast(loaded ? 'Experiment updated' : 'Experiment saved', 'success')
      onLoadedChange(row.$id)
      setName('')
      refresh()
    },
    onError: (err) => toast(err.message, 'danger'),
  })
  const remove = useMutation({
    mutationFn: (id) => deleteSnippet(id),
    onSuccess: (_d, id) => {
      toast('Experiment deleted', 'success')
      if (id === loadedId) onLoadedChange(null)
      setToDelete(null)
      refresh()
    },
    onError: (err) => toast(err.message, 'danger'),
  })

  return (
    <Card>
      <CardHeader title="Saved experiments" description="Stored in your account, not in the page you inspect." />
      <div className="space-y-4 p-5">
        <form
          onSubmit={(e) => { e.preventDefault(); save.mutate() }}
          className="flex flex-wrap items-end gap-2"
          noValidate
        >
          <Input label={loaded ? `Rename “${loaded.name}” (optional)` : 'Name'} className="min-w-40 flex-1" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Larger buttons" />
          <Button type="submit" loading={save.isPending}><Save aria-hidden className="h-4 w-4" /> {loaded ? 'Update' : 'Save'}</Button>
          {loaded && <Button variant="ghost" onClick={() => { onLoadedChange(null); setName('') }}>Save as new</Button>}
        </form>

        {list.isPending ? (
          <Skeleton className="h-16 rounded-xl" />
        ) : list.isError ? (
          <p role="alert" className="text-sm text-danger">Could not load saved experiments: {list.error.message}</p>
        ) : list.data.length === 0 ? (
          <p className="text-sm text-muted">No saved experiments yet.</p>
        ) : (
          <ul className="divide-y divide-line/15">
            {list.data.map((s) => (
              <li key={s.$id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.name}{s.$id === loadedId && <span className="ml-2 text-xs text-accent">loaded</span>}</p>
                  <p className="text-xs text-muted">{s.css.length} characters · {formatDateTime(s.$updatedAt)}</p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => onLoad(s)}>Load</Button>
                <Button variant="ghost" size="sm" aria-label={`Delete ${s.name}`} onClick={() => setToDelete(s)} className="h-8 w-8 px-0"><Trash2 aria-hidden className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmDialog open={Boolean(toDelete)} onClose={() => setToDelete(null)} danger title="Delete experiment?" message={`“${toDelete?.name}” will be permanently deleted.`} confirmLabel="Delete" loading={remove.isPending} onConfirm={() => remove.mutate(toDelete.$id)} />
    </Card>
  )
}
