import { apiDownload } from '../../lib/api'
import { account, storage, BUCKET_ID, ID, Query } from '../../lib/appwrite'
import { createRow, deleteFile, deleteRow, listAllRows, ownerPermissions } from '../../lib/db'
import { listDiagnostics } from '../diagnostics/diagnosticsApi'
import { reportFileName } from './reportBuilder'

export const fetchPdf = (report, signal) =>
  apiDownload('/api/reports/pdf', { method: 'POST', body: JSON.stringify(report), signal })

export const jsonBlob = (report) => new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })

/** Hand a blob to the browser as a file download. */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const loadFindings = (sessionId) => listDiagnostics(sessionId)

/** Keep a copy in Appwrite Storage (owner-only) with a row in the reports table. */
export async function saveReport({ userId, sessionId, report, format, blob }) {
  const file = new File([blob], reportFileName(report, format), { type: blob.type })
  const f = await storage.createFile({ bucketId: BUCKET_ID, fileId: ID.unique(), file, permissions: ownerPermissions(userId) })
  try {
    return await createRow('reports', userId, { sessionId, title: report.title.slice(0, 200), format, fileId: f.$id })
  } catch (err) {
    await deleteFile(f.$id).catch(() => {}) // never leave an orphan file behind
    throw err
  }
}

export const listReports = (userId) => listAllRows('reports', [Query.equal('userId', userId), Query.orderDesc('$createdAt')])

export async function removeReport(row) {
  await deleteFile(row.fileId)
  await deleteRow('reports', row.$id)
}

/** Download a stored report with the user's JWT (works even when third-party cookies are blocked). */
export async function fetchStoredReport(row) {
  const url = String(storage.getFileView({ bucketId: BUCKET_ID, fileId: row.fileId }))
  const { jwt } = await account.createJWT()
  const res = await fetch(url, { headers: { 'X-Appwrite-Project': import.meta.env.VITE_APPWRITE_PROJECT_ID, 'X-Appwrite-JWT': jwt } })
  if (!res.ok) throw new Error(res.status === 404 ? 'The stored file no longer exists' : `Could not download the report (${res.status})`)
  return res.blob()
}
