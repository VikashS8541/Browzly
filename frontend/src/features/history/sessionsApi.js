import { Query } from '../../lib/appwrite'
import { deleteSessionData, listRows } from '../../lib/db'

export const SESSIONS_PAGE_SIZE = 15

/** Test sessions for the current user, newest first, with optional project/status/URL filters. */
export function listSessions({ userId, projectId, status = 'all', search = '', page = 0, pageSize = SESSIONS_PAGE_SIZE }) {
  const queries = [Query.equal('userId', userId)]
  if (projectId) queries.push(Query.equal('projectId', projectId))
  if (status !== 'all') queries.push(Query.equal('status', status))
  if (search.trim()) queries.push(Query.contains('url', search.trim()))
  queries.push(Query.orderDesc('$createdAt'), Query.limit(pageSize), Query.offset(page * pageSize))
  return listRows('test_sessions', queries)
}

/** Delete one test session with its findings, screenshots, comparisons and saved reports (and their files). */
export const deleteSession = (sessionId) => deleteSessionData(sessionId)
