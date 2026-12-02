import { apiFetch } from '../../lib/api'

const base = '/api/inspector/sessions'
const post = (path, body) => apiFetch(`${base}${path}`, { method: 'POST', body: JSON.stringify(body ?? {}) })

export const openSession = (payload) => post('', payload)
export const getSession = (id) => apiFetch(`${base}/${id}`)
export const takeScreenshot = (id) => post(`/${id}/screenshot`)
export const getDom = (id) => apiFetch(`${base}/${id}/dom`)
export const pickAt = (id, point) => post(`/${id}/pick`, point)
export const getElement = (id, path) => post(`/${id}/element`, { path })
export const applyCss = (id, css) => post(`/${id}/css`, { css })
export const setViewport = (id, viewport) => post(`/${id}/viewport`, viewport)
export const closeSession = (id) => apiFetch(`${base}/${id}`, { method: 'DELETE' })
