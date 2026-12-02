import { Query } from '../../lib/appwrite'
import { createRow, deleteRow, deleteRowsWhere, deleteSessionData, listAllRows, listRows, updateRow, PAGE_LIMIT_MAX } from '../../lib/db'
import { normalizeHttpUrl } from '../../lib/format'

export const PROJECTS_PAGE_SIZE = 12

/** @param {{ userId: string, search?: string, status?: 'all'|'active'|'archived', page?: number }} p */
export async function listProjects({ userId, search = '', status = 'all', page = 0 }) {
  const queries = [Query.equal('userId', userId)]
  if (status !== 'all') queries.push(Query.equal('status', status))
  if (search.trim()) queries.push(Query.search('name', search.trim()))
  queries.push(Query.orderDesc('$updatedAt'), Query.limit(PROJECTS_PAGE_SIZE), Query.offset(page * PROJECTS_PAGE_SIZE))
  const { rows, total } = await listRows('projects', queries)

  // One query for the page's website counts (capped at 100 rows, enough for 12 projects in normal use).
  const ids = rows.map((r) => r.$id)
  const counts = {}
  if (ids.length) {
    const sites = await listRows('websites', [Query.equal('projectId', ids), Query.limit(PAGE_LIMIT_MAX)])
    for (const s of sites.rows) counts[s.projectId] = (counts[s.projectId] || 0) + 1
  }
  return { rows: rows.map((r) => ({ ...r, websiteCount: counts[r.$id] || 0 })), total }
}

/** Up to 100 projects (id + name) for filter dropdowns. */
export const listProjectOptions = (userId) =>
  listRows('projects', [Query.equal('userId', userId), Query.orderAsc('name'), Query.limit(PAGE_LIMIT_MAX)]).then((r) => r.rows)

export const getProject = (id) =>
  listRows('projects', [Query.equal('$id', id), Query.limit(1)]).then(({ rows }) => {
    if (!rows[0]) throw Object.assign(new Error('Project not found'), { code: 404 })
    return rows[0]
  })

export const createProject = (userId, { name, description }) =>
  createRow('projects', userId, { name: name.trim(), description: description?.trim() || '', status: 'active' })

export const updateProject = (id, { name, description, status }) =>
  updateRow('projects', id, {
    ...(name !== undefined && { name: name.trim() }),
    ...(description !== undefined && { description: description.trim() }),
    ...(status !== undefined && { status }),
  })

/** Delete a project and everything that belongs to it. */
export async function deleteProject(id) {
  const sessions = await listAllRows('test_sessions', [Query.equal('projectId', id)])
  for (const s of sessions) await deleteSessionData(s.$id)
  await deleteRowsWhere('websites', [Query.equal('projectId', id)])
  await deleteRowsWhere('browser_configs', [Query.equal('projectId', id)])
  await deleteRowsWhere('css_snippets', [Query.equal('projectId', id)])
  await deleteRow('projects', id)
}

// ---- websites ----
export const listWebsites = (projectId) =>
  listAllRows('websites', [Query.equal('projectId', projectId), Query.orderAsc('$createdAt')])

export async function addWebsite(userId, projectId, { url, label }) {
  const href = normalizeHttpUrl(url)
  if (!href) throw new Error('Enter a full URL starting with http:// or https://')
  const existing = await listRows('websites', [Query.equal('projectId', projectId), Query.equal('url', href), Query.limit(1)])
  if (existing.rows.length) throw new Error('This URL is already in the project')
  return createRow('websites', userId, { projectId, url: href, label: label?.trim() || '' })
}

export const removeWebsite = (id) => deleteRow('websites', id)

// ---- browser configurations ----
export const listBrowserConfigs = (projectId) =>
  listAllRows('browser_configs', [Query.equal('projectId', projectId), Query.orderAsc('$createdAt')])

export const createBrowserConfig = (userId, projectId, { name, config }) =>
  createRow('browser_configs', userId, { projectId, name: name.trim(), config: JSON.stringify(config) })

export const deleteBrowserConfig = (id) => deleteRow('browser_configs', id)
