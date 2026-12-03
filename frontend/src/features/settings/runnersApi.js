import { apiFetch } from '../../lib/api'

export const fetchRunners = () => apiFetch('/api/runners')
