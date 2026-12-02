import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import JavaScriptPage from '../features/diagnostics/JavaScriptPage'
import NetworkPage from '../features/diagnostics/NetworkPage'
import { maskDetails, maskText, maskUrl } from '../features/diagnostics/mask'
import { buildFindingRows, MAX_SAVED_FINDINGS } from '../features/diagnostics/diagnosticsApi'
import { collectEvents, filterGroups, groupEvents } from '../features/diagnostics/jsView'
import { filterRequests, formatBytes, formatMs, sortRequests, statusClass } from '../features/diagnostics/networkView'
import { useRunStore } from '../stores/runStore'
import * as api from '../features/testing/testingApi'

vi.mock('../features/testing/testingApi', async (orig) => ({
  ...(await orig()),
  fetchEngines: vi.fn(),
  runTest: vi.fn(),
  saveSession: vi.fn(),
}))

const net = (over) => ({ id: 1, method: 'GET', url: 'https://a.test/app.js', type: 'script', isNavigation: false, startMs: 0, durationMs: 10, status: 200, size: 100, ...over })
const result = (engine, over = {}) => ({
  engine, label: `${engine} label`, ok: true,
  diagnostics: {
    console: { entries: [{ type: 'error', text: 'boom-console', tMs: 5 }, { type: 'log', text: 'hello', tMs: 6 }], counts: { error: 1, log: 1 } },
    errors: [{ message: 'boom-uncaught', stack: 'at x (app.js:1:1)', tMs: 20 }],
    rejections: [{ message: 'boom-reject', tMs: 30 }],
    network: {
      entries: [
        net({ id: 1, url: 'https://a.test/', type: 'document', isNavigation: true, durationMs: 120, size: 2048, responseHeaders: { 'set-cookie': '[redacted]' } }),
        net({ id: 2, url: 'https://a.test/missing.png', type: 'image', status: 404, startMs: 130, durationMs: 40 }),
        net({ id: 3, url: 'https://a.test/api', type: 'fetch', status: null, error: 'Connection refused', startMs: 140, durationMs: 5 }),
      ],
      dropped: 0,
      totals: { requests: 3, failed: 2, blocked: 0, bytes: 2148, finishMs: 170, byType: {} },
    },
    issues: [],
    ...over,
  },
})

describe('mask', () => {
  it('removes query strings from URLs and free text', () => {
    expect(maskUrl('https://a.test/p?token=abc#x')).toBe('https://a.test/p?…')
    expect(maskUrl('https://a.test/p')).toBe('https://a.test/p')
    expect(maskText('GET https://a.test/x?key=SECRET failed')).toBe('GET https://a.test/x?… failed')
    expect(JSON.stringify(maskDetails({ url: 'https://a.test/x?k=SECRET', stack: 'at https://a.test/a.js?v=SECRET:1' }))).not.toContain('SECRET')
  })
})

describe('buildFindingRows', () => {
  it('sorts by severity, masks and caps the rows', () => {
    const issues = Array.from({ length: MAX_SAVED_FINDINGS + 5 }, (_, i) => ({ category: 'network', severity: i === 0 ? 'critical' : 'warning', title: `t${i} https://a.test/?k=SECRET`, count: 1, details: { url: 'https://a.test/?k=SECRET' } }))
    issues.reverse()
    const { rows, dropped } = buildFindingRows([{ engine: 'chromium', diagnostics: { issues } }], 's1')
    expect(rows).toHaveLength(MAX_SAVED_FINDINGS)
    expect(dropped).toBe(5)
    expect(rows[0].severity).toBe('critical')
    expect(rows[0]).toMatchObject({ sessionId: 's1', browser: 'chromium', category: 'network' })
    expect(JSON.stringify(rows)).not.toContain('SECRET')
  })
})

describe('jsView', () => {
  it('groups across engines and flags what only some engines saw', () => {
    const a = result('chromium')
    const b = result('firefox', { errors: [] })
    const groups = groupEvents(collectEvents([a, b]), ['chromium', 'firefox'])
    const uncaught = groups.find((g) => g.kind === 'uncaught')
    expect(uncaught.onlyIn).toEqual(['chromium'])
    expect(groups.find((g) => g.text === 'boom-console')).toMatchObject({ count: 2, onlyIn: null })
    expect(groups[0].level).toBe('error')
    expect(filterGroups(groups, { level: 'warnings' })).toEqual([])
    expect(filterGroups(groups, { kind: 'rejection' })).toHaveLength(1)
    expect(filterGroups(groups, { text: 'HELLO' })).toHaveLength(1)
  })
})

describe('networkView', () => {
  const entries = result('chromium').diagnostics.network.entries
  it('classifies, filters and sorts', () => {
    expect(entries.map(statusClass)).toEqual(['2xx', '4xx', 'failed'])
    expect(statusClass(net({ blocked: 'x', status: null }))).toBe('blocked')
    expect(filterRequests(entries, { type: 'image' })).toHaveLength(1)
    expect(filterRequests(entries, { type: 'fetch' })).toHaveLength(1)
    expect(filterRequests(entries, { status: 'failed' })).toHaveLength(1)
    expect(filterRequests(entries, { text: 'MISSING' })).toHaveLength(1)
    expect(sortRequests(entries, 'time', 'desc')[0].id).toBe(1)
    expect(sortRequests(entries, 'status', 'asc').at(-1).id).toBe(3)
  })
  it('formats sizes and times', () => {
    expect(formatBytes(null)).toBe('—')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 kB')
    expect(formatBytes(3 * 1048576)).toBe('3.0 MB')
    expect(formatMs(42.4)).toBe('42 ms')
    expect(formatMs(1500)).toBe('1.50 s')
  })
})

function renderPage(Page) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}><MemoryRouter><Page /></MemoryRouter></QueryClientProvider>,
  )
}

const publish = (results) => useRunStore.getState().setRun({ url: 'https://a.test/', viewport: { width: 1366, height: 768 }, out: { results, host: {} }, at: 1, sessionId: 'sess1', projectId: '' })

beforeEach(() => {
  useRunStore.getState().clear()
  vi.clearAllMocks()
  api.fetchEngines.mockResolvedValue({ engines: [{ id: 'chromium', label: 'Chromium (Playwright build)', available: true }], host: {} })
})

describe('JavaScriptPage', () => {
  it('shows an honest empty state before any run', async () => {
    renderPage(JavaScriptPage)
    expect(await screen.findByText('No run yet')).toBeInTheDocument()
  })

  it('lists real events, filters them and links to saved findings', async () => {
    publish([result('chromium')])
    const user = userEvent.setup()
    renderPage(JavaScriptPage)
    expect(await screen.findByText('boom-uncaught')).toBeInTheDocument()
    expect(screen.getByTestId('chromium-uncaught')).toHaveTextContent('1')
    expect(screen.getByRole('link', { name: 'Saved findings' })).toHaveAttribute('href', '/history/sess1')
    await user.selectOptions(screen.getByLabelText('Filter by source'), 'rejection')
    expect(screen.queryByText('boom-uncaught')).not.toBeInTheDocument()
    expect(screen.getByText('boom-reject')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Filter by source'), 'all')
    await user.type(screen.getByLabelText('Search messages'), 'zzz')
    expect(screen.getByText('No events match the filters.')).toBeInTheDocument()
  })

  it('says so when the page is clean', async () => {
    publish([result('chromium', { errors: [], rejections: [], console: { entries: [], counts: {} } })])
    renderPage(JavaScriptPage)
    expect(await screen.findByText(/no console output and no JavaScript errors/)).toBeInTheDocument()
  })
})

describe('NetworkPage', () => {
  it('shows the empty state, then the real capture with filters and details', async () => {
    renderPage(NetworkPage)
    expect(await screen.findByText('No capture yet')).toBeInTheDocument()
  })

  it('renders requests, filters by type and opens redacted details', async () => {
    publish([result('chromium'), result('firefox')])
    const user = userEvent.setup()
    renderPage(NetworkPage)
    expect(await screen.findByRole('tab', { name: 'firefox label' })).toBeInTheDocument()
    expect(screen.getByTestId('net-Requests')).toHaveTextContent('3')
    expect(screen.getByText('Showing 3 of 3 requests')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Images' }))
    expect(screen.getByText('Showing 1 of 3 requests')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'All' }))
    const table = screen.getByRole('table')
    await user.click(within(table).getByRole('button', { name: 'a.test' }))
    const details = screen.getByRole('region', { name: 'Request details' })
    expect(within(details).getByText('[redacted]')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close details' }))
    expect(screen.queryByRole('region', { name: 'Request details' })).not.toBeInTheDocument()
  })
})
