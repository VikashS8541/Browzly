import { Query } from '../../lib/appwrite'
import { createRow, listAllRows } from '../../lib/db'
import { maskDetails, maskText } from './mask'

export const MAX_SAVED_FINDINGS = 200
const SEVERITY_ORDER = { critical: 0, error: 1, warning: 2, info: 3 }

/** Rows for every finding of every engine in a run, most severe first, capped. Pure, so it is unit tested. */
export function buildFindingRows(results, sessionId) {
  const rows = []
  for (const r of results ?? []) {
    for (const i of r.diagnostics?.issues ?? []) {
      rows.push({
        sessionId,
        category: i.category,
        severity: i.severity,
        browser: r.engine,
        title: maskText(i.title).slice(0, 500),
        details: JSON.stringify(maskDetails(i.details ?? {})).slice(0, 8000),
        count: i.count,
      })
    }
  }
  rows.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
  return { rows: rows.slice(0, MAX_SAVED_FINDINGS), dropped: Math.max(0, rows.length - MAX_SAVED_FINDINGS) }
}

/** Persist findings (owner-only rows) so they appear in History and on the Dashboard. */
export async function saveDiagnostics({ userId, sessionId, results }) {
  const { rows, dropped } = buildFindingRows(results, sessionId)
  for (let i = 0; i < rows.length; i += 6) await Promise.all(rows.slice(i, i + 6).map((row) => createRow('diagnostics', userId, row)))
  return { saved: rows.length, dropped }
}

export const listDiagnostics = (sessionId) =>
  listAllRows('diagnostics', [Query.equal('sessionId', sessionId), Query.orderAsc('$createdAt')])
