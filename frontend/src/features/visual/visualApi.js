import { apiFetch } from '../../lib/api'
import { account, storage, BUCKET_ID, ID, Query } from '../../lib/appwrite'
import { createRow, deleteFile, deleteRow, listAllRows, ownerPermissions } from '../../lib/db'

export const compareImages = (a, b, threshold, signal) =>
  apiFetch('/api/visual/compare', { method: 'POST', body: JSON.stringify({ a, b, threshold }), signal })

/** Width and height from a base64 PNG's header (no decoding of the image). */
export function pngSize(base64) {
  try {
    const bytes = atob(base64.slice(0, 44))
    if (bytes.charCodeAt(1) !== 0x50) return null
    const u32 = (o) => ((bytes.charCodeAt(o) << 24) | (bytes.charCodeAt(o + 1) << 16) | (bytes.charCodeAt(o + 2) << 8) | bytes.charCodeAt(o + 3)) >>> 0
    return { width: u32(16), height: u32(20) }
  } catch {
    return null
  }
}

export const b64ToBlob = (b64, mime = 'image/png') => {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
  return new Blob([out], { type: mime })
}

const blobToB64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1])
    r.onerror = () => reject(new Error('Could not read the image'))
    r.readAsDataURL(blob)
  })

const parse = (text, fallback = {}) => {
  try { return JSON.parse(text) ?? fallback } catch { return fallback }
}
export const metaOf = (row) => parse(row.metadata)

async function uploadPng(userId, b64, name) {
  const file = new File([b64ToBlob(b64)], `${name}.png`, { type: 'image/png' })
  const f = await storage.createFile({ bucketId: BUCKET_ID, fileId: ID.unique(), file, permissions: ownerPermissions(userId) })
  return f.$id
}

/** Download a stored PNG as base64. Uses the user's JWT so it works even when third-party cookies are blocked. */
export async function fetchStoredPng(fileId) {
  const url = String(storage.getFileView({ bucketId: BUCKET_ID, fileId }))
  const { jwt } = await account.createJWT()
  const res = await fetch(url, { headers: { 'X-Appwrite-Project': import.meta.env.VITE_APPWRITE_PROJECT_ID, 'X-Appwrite-JWT': jwt } })
  if (!res.ok) throw new Error(res.status === 404 ? 'The stored screenshot no longer exists' : `Could not download the screenshot (${res.status})`)
  return blobToB64(await res.blob())
}

const newSession = (userId, { url, engines, kind, viewport, fullPage }) =>
  createRow('test_sessions', userId, {
    url: url.slice(0, 2048),
    status: 'completed',
    browsers: engines,
    categories: ['screenshot'],
    config: JSON.stringify({ kind, viewport, fullPage }),
    summary: JSON.stringify({ loadMs: null, engines: {} }),
    environment: JSON.stringify({}),
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
  })

async function saveShot(userId, sessionId, { b64, engine, viewport, fullPage, meta }) {
  const size = pngSize(b64) ?? viewport
  const fileId = await uploadPng(userId, b64, `${engine}-${size.width}x${size.height}`)
  return createRow('screenshots', userId, {
    sessionId, fileId, browser: engine, device: `${viewport.width}x${viewport.height}`.slice(0, 64),
    width: size.width, height: size.height, fullPage: Boolean(fullPage), metadata: JSON.stringify(meta),
  })
}

/** Keep a screenshot as a named baseline. It gets its own history session, so deleting that session removes it too. */
export async function saveBaseline({ userId, url, engine, viewport, fullPage, b64, name }) {
  const session = await newSession(userId, { url, engines: [engine], kind: 'baseline', viewport, fullPage })
  return saveShot(userId, session.$id, { b64, engine, viewport, fullPage, meta: { kind: 'baseline', name: name.slice(0, 80), url, viewport } })
}

export async function listBaselines(userId) {
  const rows = await listAllRows('screenshots', [Query.equal('userId', userId), Query.orderDesc('$createdAt')])
  return rows.filter((r) => metaOf(r).kind === 'baseline')
}

/** Persist a comparison: both images (unless already stored), the diff image and the comparison row. */
export async function saveComparison({ userId, url, a, b, result, threshold, viewport, fullPage }) {
  let session = null
  const ensureSession = async () => (session ??= await newSession(userId, { url, engines: [a.engine, b.engine], kind: 'comparison', viewport, fullPage }))
  const store = async (side) => side.row ?? saveShot(userId, (await ensureSession()).$id, { b64: side.b64, engine: side.engine, viewport, fullPage, meta: { kind: 'capture', url, viewport } })
  const [rowA, rowB] = [await store(a), await store(b)]
  const diffFileId = await uploadPng(userId, result.diff.base64, 'diff')
  return createRow('comparisons', userId, {
    baseScreenshotId: rowA.$id,
    headScreenshotId: rowB.$id,
    diffFileId,
    diffPercent: result.diffPercent,
    threshold,
    regions: JSON.stringify({ regions: result.regions, width: result.width, height: result.height, sizeMismatch: result.sizeMismatch, url, ownSession: session?.$id ?? null }),
  })
}

export const listComparisons = (userId) => listAllRows('comparisons', [Query.equal('userId', userId), Query.orderDesc('$createdAt')])

export async function listScreenshotsById(userId) {
  const rows = await listAllRows('screenshots', [Query.equal('userId', userId)])
  return new Map(rows.map((r) => [r.$id, r]))
}

/** Delete a comparison, its diff image, any captures it created, and its own history session. */
export async function deleteComparison(c, shots) {
  const info = parse(c.regions)
  await deleteRow('comparisons', c.$id)
  if (c.diffFileId) await deleteFile(c.diffFileId)
  for (const id of [c.baseScreenshotId, c.headScreenshotId]) {
    const s = shots.get(id)
    if (s && metaOf(s).kind === 'capture') {
      await deleteFile(s.fileId)
      await deleteRow('screenshots', s.$id).catch(() => {})
    }
  }
  if (info.ownSession) await deleteRow('test_sessions', info.ownSession).catch(() => {})
}

export async function deleteBaseline(baseline, comparisons, shots) {
  for (const c of comparisons.filter((x) => x.baseScreenshotId === baseline.$id || x.headScreenshotId === baseline.$id)) await deleteComparison(c, shots)
  await deleteFile(baseline.fileId)
  await deleteRow('screenshots', baseline.$id)
  await deleteRow('test_sessions', baseline.sessionId).catch(() => {})
}
