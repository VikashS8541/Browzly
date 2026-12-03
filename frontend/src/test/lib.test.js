import { describe, it, expect, vi, beforeEach } from 'vitest'
import { averageLoadMs, browserUsage, dailyTrend, distinctSites } from '../features/dashboard/stats'
import { normalizeHttpUrl, relativeTime, safeJson } from '../lib/format'
import { VIEWPORT_GROUPS } from '../lib/catalog'
import { configSchema, projectSchema, websiteSchema } from '../features/projects/schemas'

describe('dashboard stats', () => {
  const sessions = [
    { url: 'https://a.com/x', browsers: ['chromium', 'firefox'], status: 'completed', $createdAt: '2026-12-02T10:00:00Z', summary: '{"loadMs":1000}' },
    { url: 'https://a.com/y', browsers: ['chromium'], status: 'failed', $createdAt: '2026-12-02T11:00:00Z', summary: '{"loadMs":3000}' },
    { url: 'https://b.org', browsers: ['webkit'], status: 'running', $createdAt: '2026-11-30T11:00:00Z' },
    { url: 'not a url', browsers: ['mystery'], status: 'completed', $createdAt: '2026-01-01T00:00:00Z' },
  ]

  it('counts distinct hostnames and ignores malformed URLs', () => {
    expect(distinctSites(sessions)).toBe(2)
    expect(distinctSites([])).toBe(0)
  })

  it('counts engine usage, sorted, including unknown engines', () => {
    expect(browserUsage(sessions)).toEqual([
      { id: 'chromium', label: 'Chromium', count: 2 },
      { id: 'firefox', label: 'Firefox', count: 1 },
      { id: 'webkit', label: 'WebKit', count: 1 },
      { id: 'mystery', label: 'mystery', count: 1 },
    ])
    expect(browserUsage([])).toEqual([])
  })

  it('buckets sessions per day over a fixed window', () => {
    const trend = dailyTrend(sessions, 7, new Date(2026, 11, 2, 15, 0, 0))
    expect(trend).toHaveLength(7)
    expect(trend[6]).toMatchObject({ completed: 1, failed: 1, other: 0 }) // Dec 2
    expect(trend[4]).toMatchObject({ other: 1 }) // Nov 30 running
    expect(trend.reduce((n, d) => n + d.completed + d.failed + d.other, 0)).toBe(3) // Jan 1 is out of range
  })

  it('averages only real load measurements, null when there are none', () => {
    expect(averageLoadMs(sessions)).toBe(2000)
    expect(averageLoadMs([{ summary: '{}' }, { summary: 'garbage' }, {}])).toBeNull()
  })
})

describe('format helpers', () => {
  it('normalizes only http(s) URLs', () => {
    expect(normalizeHttpUrl(' https://Example.com ')).toBe('https://example.com/')
    expect(normalizeHttpUrl('http://localhost:3000/a')).toBe('http://localhost:3000/a')
    for (const bad of ['ftp://x.com', 'javascript:alert(1)', 'example.com', '', 'file:///etc/passwd']) {
      expect(normalizeHttpUrl(bad)).toBeNull()
    }
  })

  it('formats relative time', () => {
    const now = new Date('2026-12-02T12:00:00Z').getTime()
    expect(relativeTime('2026-12-02T09:00:00Z', now)).toMatch(/3 hours ago/)
    expect(relativeTime('2026-11-30T12:00:00Z', now)).toMatch(/2 days ago/)
    expect(relativeTime(null)).toBe('—')
  })

  it('parses JSON safely', () => {
    expect(safeJson('{"a":1}')).toEqual({ a: 1 })
    expect(safeJson('nope', 'fallback')).toBe('fallback')
    expect(safeJson(null, 5)).toBe(5)
  })
})

describe('validation schemas', () => {
  it('project name is required and bounded', () => {
    expect(projectSchema.safeParse({ name: '  ', description: '' }).success).toBe(false)
    expect(projectSchema.safeParse({ name: 'x'.repeat(121), description: '' }).success).toBe(false)
    expect(projectSchema.safeParse({ name: 'Shop', description: '' }).success).toBe(true)
  })

  it('website URL must be http(s)', () => {
    expect(websiteSchema.safeParse({ url: 'javascript:alert(1)', label: '' }).success).toBe(false)
    expect(websiteSchema.safeParse({ url: 'https://example.com', label: 'Home' }).success).toBe(true)
  })

  it('browser config needs an engine and sane viewport bounds', () => {
    const base = { name: 'Mobile', browsers: ['chromium'], width: '390', height: '844' }
    expect(configSchema.safeParse(base).success).toBe(true)
    expect(configSchema.parse(base).width).toBe(390) // string input coerced
    expect(configSchema.safeParse({ ...base, browsers: [] }).success).toBe(false)
    expect(configSchema.safeParse({ ...base, browsers: ['netscape'] }).success).toBe(false)
    expect(configSchema.safeParse({ ...base, width: 100 }).success).toBe(false)
    expect(configSchema.safeParse({ ...base, height: 9000 }).success).toBe(false)
    expect(configSchema.safeParse({ ...base, width: 400.5 }).success).toBe(false)
  })
})

// ---- cascade delete ----
const calls = []
const rowsByTable = {}
vi.mock('../lib/appwrite', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    tablesDB: {
      listRows: vi.fn(async ({ tableId, queries }) => {
        const filter = queries.join('|')
        const all = rowsByTable[tableId] ?? []
        const rows = all.filter((r) => !r.deleted && (filter.includes('Id') || true))
        return { rows: rows.slice(0, 100), total: rows.length }
      }),
      deleteRow: vi.fn(async ({ tableId, rowId }) => {
        calls.push(`row:${tableId}:${rowId}`)
        const r = (rowsByTable[tableId] ?? []).find((x) => x.$id === rowId)
        if (r) r.deleted = true
      }),
    },
    storage: { deleteFile: vi.fn(async ({ fileId }) => { calls.push(`file:${fileId}`) }) },
  }
})

describe('deleteSessionData', () => {
  beforeEach(() => {
    calls.length = 0
    for (const k of Object.keys(rowsByTable)) delete rowsByTable[k]
  })

  it('removes findings, screenshots and their files, comparisons, reports and finally the session', async () => {
    const { deleteSessionData } = await import('../lib/db')
    rowsByTable.diagnostics = [{ $id: 'd1' }]
    rowsByTable.screenshots = [{ $id: 's1', fileId: 'fileS1' }]
    rowsByTable.comparisons = [{ $id: 'c1', diffFileId: 'diff1' }]
    rowsByTable.reports = [{ $id: 'r1', fileId: 'fileR1' }]
    rowsByTable.test_sessions = [{ $id: 'sess' }]

    await deleteSessionData('sess')

    expect(calls).toEqual(expect.arrayContaining([
      'row:diagnostics:d1', 'row:screenshots:s1', 'row:comparisons:c1', 'row:reports:r1', 'row:test_sessions:sess',
      'file:fileS1', 'file:diff1', 'file:fileR1',
    ]))
    expect(calls[calls.length - 1]).toBe('row:test_sessions:sess') // the session goes last
  })

  it('is a no-op for related tables that are empty', async () => {
    const { deleteSessionData } = await import('../lib/db')
    rowsByTable.test_sessions = [{ $id: 'sess' }]
    await deleteSessionData('sess')
    expect(calls).toEqual(['row:test_sessions:sess'])
  })
})

describe('viewport presets', () => {
  it('lists every size once: no size appears in two groups', () => {
    const all = VIEWPORT_GROUPS.flatMap((g) => g.sizes.map(([w, h]) => `${w}x${h}`))
    expect(new Set(all).size).toBe(all.length)
  })

  it('still offers every size that was offered before, including the default', () => {
    const all = VIEWPORT_GROUPS.flatMap((g) => g.sizes.map(([w, h]) => `${w}x${h}`))
    for (const s of ['1920x1080', '1680x1050', '1440x900', '1366x768', '1280x720', '1536x864', '1024x768', '820x1180', '768x1024', '430x932', '414x896', '390x844', '375x812', '360x800', '320x568']) expect(all).toContain(s)
  })
})
