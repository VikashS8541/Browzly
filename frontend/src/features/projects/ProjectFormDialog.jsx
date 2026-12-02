import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Textarea } from '../../components/ui/Select'
import { Button } from '../../components/ui/Button'
import { projectSchema } from './schemas'
import { useProjectMutations } from './useProjects'

function ProjectForm({ project, onDone }) {
  const { create, update } = useProjectMutations()
  const mutation = project ? update : create
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(projectSchema),
    defaultValues: { name: project?.name ?? '', description: project?.description ?? '' },
  })
  const onSubmit = (values) =>
    mutation.mutate(project ? { id: project.$id, ...values } : values, { onSuccess: (row) => onDone(row) })

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Input label="Name" autoFocus error={errors.name?.message} {...register('name')} />
      <Textarea label="Description (optional)" error={errors.description?.message} {...register('description')} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={() => onDone()}>Cancel</Button>
        <Button type="submit" loading={mutation.isPending}>{project ? 'Save changes' : 'Create project'}</Button>
      </div>
    </form>
  )
}

/** Create (project = null) or edit a project. `onDone(row?)` closes the dialog; row is passed on success. */
export function ProjectFormDialog({ open, project, onClose, onSaved }) {
  return (
    <Modal open={open} onClose={onClose} title={project ? 'Edit project' : 'New project'}>
      <ProjectForm
        project={project}
        onDone={(row) => {
          if (row) onSaved?.(row)
          onClose()
        }}
      />
    </Modal>
  )
}
