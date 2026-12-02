import { Query } from '../../lib/appwrite'
import { listRows } from '../../lib/db'
import { averageLoadMs, browserUsage, dailyTrend, distinctSites } from './stats'

export const RECENT_SESSIONS_SAMPLE = 100

/**
 * Everything the dashboard shows, from the user's own saved rows. Totals use Appwrite's row
 * counts; websites, browser usage, trend and load time are computed from the latest sample of sessions.
 */
export async function getDashboardData(userId) {
  const mine = [Query.equal('userId', userId)]
  const count = (table, extra = []) =>
    listRows(table, [...mine, ...extra, Query.limit(1)]).then((r) => r.total)
  const finding = (category) => count('diagnostics', [Query.equal('category', category)])

  const [projects, sessions, completed, failed, javascript, network, css, accessibility, recent, recentProjects] =
    await Promise.all([
      count('projects'),
      count('test_sessions'),
      count('test_sessions', [Query.equal('status', 'completed')]),
      count('test_sessions', [Query.equal('status', 'failed')]),
      finding('javascript'),
      finding('network'),
      finding('css'),
      finding('accessibility'),
      listRows('test_sessions', [...mine, Query.orderDesc('$createdAt'), Query.limit(RECENT_SESSIONS_SAMPLE)]),
      listRows('projects', [...mine, Query.equal('status', 'active'), Query.orderDesc('$updatedAt'), Query.limit(4)]),
    ])

  const sample = recent.rows
  return {
    totals: { projects, sessions, completed, failed, javascript, network, css, accessibility },
    sampleSize: sample.length,
    sampleIsPartial: sessions > sample.length,
    websites: distinctSites(sample),
    avgLoadMs: averageLoadMs(sample),
    browserUsage: browserUsage(sample),
    trend: dailyTrend(sample),
    recentSessions: sample.slice(0, 5),
    recentProjects: recentProjects.rows,
  }
}
