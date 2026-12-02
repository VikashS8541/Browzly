import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Monitor, Plus, Trash2 } from 'lucide-react'
import { Card, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { ErrorState } from '../../components/feedback/ErrorState'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { ENGINES, VIEWPORT_GROUPS, engineLabel } from '../../lib/catalog'
import { safeJson } from '../../lib/format'
import { configSchema } from './schemas'
import { useBrowserConfigs, useProjectMutations } from './useProjects'

const CUSTOM = 'custom'

function ConfigForm({ projectId, onDone }) {
  const { createConfig } = useProjectMutations()
  const { register, handleSubmit, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(configSchema),
    defaultValues: { name: '', browsers: ['chromium'], width: 1366, height: 768 },
  })
  const [preset, setPreset] = useState('1366x768')

  const choosePreset = (value) => {
    setPreset(value)
    if (value !== CUSTOM) {
      const [w, h] = value.split('x').map(Number)
      setValue('width', w, { shouldValidate: true })
      setValue('height', h, { shouldValidate: true })
    }
  }
  const onSubmit = ({ name, browsers, width, height }) =>
    createConfig.mutate({ projectId, name, config: { browsers, viewport: { width, height } } }, { onSuccess: onDone })

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Input label="Name" autoFocus placeholder="e.g. Mobile smoke test" error={errors.name?.message} {...register('name')} />

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Browser engines</legend>
        <div className="space-y-2">
          {ENGINES.map((e) => (
            <label key={e.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line/25 px-3.5 py-2.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent/10">
              <input type="checkbox" value={e.id} {...register('browsers')} className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" />
              <span><span className="font-medium">{e.label}</span><span className="block text-xs text-muted">{e.note}</span></span>
            </label>
          ))}
        </div>
        {errors.browsers && <p role="alert" className="mt-1.5 text-xs text-danger">{errors.browsers.message}</p>}
      </fieldset>

      <Select label="Viewport" value={preset} onChange={(e) => choosePreset(e.target.value)}>
        {VIEWPORT_GROUPS.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.sizes.map(([w, h]) => <option key={`${g.label}${w}x${h}`} value={`${w}x${h}`}>{w} × {h}</option>)}
          </optgroup>
        ))}
        <option value={CUSTOM}>Custom size…</option>
      </Select>
      {preset === CUSTOM && (
        <div className="grid grid-cols-2 gap-3">
          <Input label="Width (px)" type="number" inputMode="numeric" error={errors.width?.message} {...register('width')} />
          <Input label="Height (px)" type="number" inputMode="numeric" error={errors.height?.message} {...register('height')} />
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" loading={createConfig.isPending}>Save configuration</Button>
      </div>
    </form>
  )
}

export function BrowserConfigsCard({ projectId }) {
  const { data, isPending, isError, error, refetch } = useBrowserConfigs(projectId)
  const { removeConfig } = useProjectMutations()
  const [creating, setCreating] = useState(false)
  const [toRemove, setToRemove] = useState(null)

  return (
    <Card>
      <CardHeader
        title="Browser configurations"
        description="Reusable browser and viewport selections."
        action={<Button variant="secondary" size="sm" onClick={() => setCreating(true)}><Plus aria-hidden className="h-4 w-4" /> New</Button>}
      />
      <div className="p-5 pt-4">
        {isPending ? (
          <div role="status" aria-label="Loading configurations"><Skeleton className="h-14" /></div>
        ) : isError ? (
          <ErrorState title="Could not load configurations" message={error.message} onRetry={refetch} />
        ) : data.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line/30 px-4 py-6 text-center text-sm text-muted">
            <Monitor aria-hidden className="mx-auto mb-2 h-5 w-5" />
            No saved configurations. Create one to reuse it when testing.
          </p>
        ) : (
          <ul className="divide-y divide-line/15">
            {data.map((c) => {
              const cfg = safeJson(c.config, {})
              return (
                <li key={c.$id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{c.name}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      {(cfg.browsers ?? []).map((b) => <Badge key={b} tone="accent">{engineLabel(b)}</Badge>)}
                      {cfg.viewport && <span>{cfg.viewport.width} × {cfg.viewport.height}</span>}
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" aria-label={`Delete configuration ${c.name}`} onClick={() => setToRemove(c)} className="h-8 w-8 px-0">
                    <Trash2 aria-hidden className="h-4 w-4" />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <Modal open={creating} onClose={() => setCreating(false)} title="New browser configuration">
        <ConfigForm projectId={projectId} onDone={() => setCreating(false)} />
      </Modal>
      <ConfirmDialog
        open={Boolean(toRemove)}
        onClose={() => setToRemove(null)}
        title="Delete configuration?"
        message={`Delete "${toRemove?.name ?? ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        danger
        loading={removeConfig.isPending}
        onConfirm={() => removeConfig.mutate({ id: toRemove.$id }, { onSuccess: () => setToRemove(null) })}
      />
    </Card>
  )
}
