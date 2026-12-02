import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../../stores/authStore'
import { useToastStore } from '../../stores/toastStore'
import * as api from './projectsApi'

export const useUserId = () => useAuthStore((s) => s.user?.$id)

export function useProjects(filters) {
  const userId = useUserId()
  return useQuery({
    queryKey: ['projects', 'list', userId, filters],
    queryFn: () => api.listProjects({ userId, ...filters }),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
  })
}

export const useProject = (id) =>
  useQuery({ queryKey: ['projects', 'detail', id], queryFn: () => api.getProject(id), retry: false })

export const useWebsites = (projectId) =>
  useQuery({ queryKey: ['projects', 'websites', projectId], queryFn: () => api.listWebsites(projectId) })

export const useBrowserConfigs = (projectId) =>
  useQuery({ queryKey: ['projects', 'configs', projectId], queryFn: () => api.listBrowserConfigs(projectId) })

/** A mutation that refreshes project data and the dashboard, and reports success/failure with a toast. */
function useAppMutation(fn, { success, invalidate = [['projects'], ['dashboard']] } = {}) {
  const qc = useQueryClient()
  const toast = useToastStore((s) => s.push)
  return useMutation({
    mutationFn: fn,
    onSuccess: (data, vars) => {
      invalidate.forEach((key) => qc.invalidateQueries({ queryKey: key }))
      if (success) toast(typeof success === 'function' ? success(data, vars) : success, 'success')
    },
    onError: (err) => toast(err.message || 'Something went wrong', 'danger'),
  })
}

export function useProjectMutations() {
  const userId = useUserId()
  return {
    create: useAppMutation((v) => api.createProject(userId, v), { success: 'Project created' }),
    update: useAppMutation(({ id, ...v }) => api.updateProject(id, v), { success: 'Project updated' }),
    remove: useAppMutation((id) => api.deleteProject(id), { success: 'Project deleted' }),
    addWebsite: useAppMutation(({ projectId, ...v }) => api.addWebsite(userId, projectId, v), { success: 'Website added' }),
    removeWebsite: useAppMutation(({ id }) => api.removeWebsite(id), { success: 'Website removed' }),
    createConfig: useAppMutation(({ projectId, ...v }) => api.createBrowserConfig(userId, projectId, v), { success: 'Configuration saved' }),
    removeConfig: useAppMutation(({ id }) => api.deleteBrowserConfig(id), { success: 'Configuration deleted' }),
  }
}
