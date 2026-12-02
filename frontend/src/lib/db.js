import { tablesDB, storage, DATABASE_ID, BUCKET_ID, ID, Permission, Role, Query } from './appwrite'

export const PAGE_LIMIT_MAX = 100

/** Row-level permissions giving only the owner access. */
export const ownerPermissions = (userId) => [
  Permission.read(Role.user(userId)),
  Permission.update(Role.user(userId)),
  Permission.delete(Role.user(userId)),
]

export const listRows = (tableId, queries = []) =>
  tablesDB.listRows({ databaseId: DATABASE_ID, tableId, queries })

export const createRow = (tableId, userId, data) =>
  tablesDB.createRow({
    databaseId: DATABASE_ID,
    tableId,
    rowId: ID.unique(),
    data: { userId, ...data },
    permissions: ownerPermissions(userId),
  })

export const updateRow = (tableId, rowId, data) =>
  tablesDB.updateRow({ databaseId: DATABASE_ID, tableId, rowId, data })

export const deleteRow = (tableId, rowId) =>
  tablesDB.deleteRow({ databaseId: DATABASE_ID, tableId, rowId })

const ignoreNotFound = (err) => {
  if (err?.code !== 404) throw err
}

export const deleteFile = (fileId) =>
  storage.deleteFile({ bucketId: BUCKET_ID, fileId }).catch(ignoreNotFound)

/** Fetch every row matching `queries` (pages of 100). Use only for bounded sets. */
export async function listAllRows(tableId, queries = []) {
  const all = []
  for (let offset = 0; ; offset += PAGE_LIMIT_MAX) {
    const { rows } = await listRows(tableId, [...queries, Query.limit(PAGE_LIMIT_MAX), Query.offset(offset)])
    all.push(...rows)
    if (rows.length < PAGE_LIMIT_MAX) return all
  }
}

/** Delete every row matching `queries`; returns the deleted rows so callers can clean up related files. */
export async function deleteRowsWhere(tableId, queries) {
  const rows = await listAllRows(tableId, queries)
  for (let i = 0; i < rows.length; i += 10) {
    await Promise.all(rows.slice(i, i + 10).map((r) => deleteRow(tableId, r.$id).catch(ignoreNotFound)))
  }
  return rows
}

/** Remove a test session and everything hanging off it: findings, screenshots (+files), comparisons, reports (+files). */
export async function deleteSessionData(sessionId) {
  await deleteRowsWhere('diagnostics', [Query.equal('sessionId', sessionId)])
  const shots = await deleteRowsWhere('screenshots', [Query.equal('sessionId', sessionId)])
  const shotIds = shots.map((s) => s.$id)
  if (shotIds.length) {
    const byBase = await deleteRowsWhere('comparisons', [Query.equal('baseScreenshotId', shotIds)])
    const byHead = await deleteRowsWhere('comparisons', [Query.equal('headScreenshotId', shotIds)])
    await Promise.all([...byBase, ...byHead].map((c) => c.diffFileId && deleteFile(c.diffFileId)))
  }
  await Promise.all(shots.map((s) => deleteFile(s.fileId)))
  const reports = await deleteRowsWhere('reports', [Query.equal('sessionId', sessionId)])
  await Promise.all(reports.map((r) => deleteFile(r.fileId)))
  await deleteRow('test_sessions', sessionId).catch(ignoreNotFound)
}
