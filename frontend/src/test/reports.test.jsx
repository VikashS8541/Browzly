import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import ReportsPage from '../features/reports/ReportsPage'
import SettingsPage from '../features/settings/SettingsPage'
import { buildReport, detailLine, reportFileName, MAX_REPORT_FINDINGS } from '../features/reports/reportBuilder'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import * as api from '../features/reports/reportsApi'
import * as sessionsApi from '../features/history/sessionsApi'
import * as runnersApi from '../features/settings/runnersApi'

vi.mock('../features/reports/reportsApi', async (orig) => ({
  ...(await orig()),
  fetchPdf: vi.fn(), downloadBlob: vi.fn(), saveReport: vi.fn(), listReports: vi.fn(), removeReport: vi.fn(), fetchStoredReport: vi.fn(), loadFindings: vi.fn(),
}))
vi.mock('../features/history/sessionsApi', async (orig) => ({ ...(await orig()), listSessions: vi.fn() }))
vi.mock('../features/settings/runnersApi', () => ({ fetchRunners: vi.fn() }))
vi.mock('../features/auth/authService', () => ({ signOut: vi.fn(), signOutEverywhere: vi.fn(), changePassword: vi.fn(), updateDisplayName: vi.fn() }))

const session = (over = {}) => ({
  $id: 's1', $createdAt: '2026-12-03T10:00:00.000Z', url: 'https://a.test/page', status: 'completed', browsers: ['chromium', 'webkit'], categories: ['javascript', 'accessibility', 'performance'],
  config: JSON.stringify({ kind: 'audit', viewport: { width: 1366, height: 768 } }), summary: '{}', environment: JSON.stringify({ host: { platform: 'win32', arch: 'x64' } }),
  startedAt: '2026-12-03T09:59:00.000Z', finishedAt: '2026-12-03T10:00:00.000Z', ...over,
})
const finding = (over = {}) => ({ severity: 'error', category: 'javascript', browser: 'chromium', title: 'TypeError: x', count: 2, details: JSON.stringify({ message: 'boom' }), ...over })

describe('buildReport', () => {
  it('summarises real findings, sorts by severity and states honest limits', () => {
    const r = buildReport({ session: session(), findings: [finding({ severity: 'info', title: 'i' }), finding({ severity: 'critical', title: 'c' }), finding({ severity: 'error', category: 'accessibility', browser: 'webkit', title: 'e', details: JSON.stringify({ kind: 'axe', ruleId: 'image-alt', impact: 'critical', nodes: [{ target: 'img.hero' }] }) })], now: new Date('2026-12-04T00:00:00Z') })
    expect(r.findings.map((f) => f.title)).toEqual(['c', 'e', 'i'])
    expect(r.summary).toEqual({ total: 3, bySeverity: { critical: 1, error: 1, info: 1 }, byCategory: { javascript: 2, accessibility: 1 }, byBrowser: { chromium: 2, webkit: 1 } })
    expect(r.session).toMatchObject({ url: 'https://a.test/page', viewport: '1366 x 768', kind: 'audit' })
    expect(r.environment).toEqual({ platform: 'win32', arch: 'x64' })
    expect(r.findings[1].detail).toBe('Rule image-alt (critical); first element: img.hero')
    expect(r.notes.join(' ')).toMatch(/not Safari/)
    expect(r.notes.join(' ')).toMatch(/does not mean the page is accessible/)
    expect(r.notes.join(' ')).toMatch(/lab data/)
    expect(r.generatedAt).toBe('2026-12-04T00:00:00.000Z')
  })

  it('caps the list, says so, and copes with empty and malformed saved data', () => {
    const many = Array.from({ length: MAX_REPORT_FINDINGS + 5 }, (_, i) => finding({ title: `f${i}` }))
    const r = buildReport({ session: session({ config: 'not json', environment: null }), findings: many })
    expect(r.findings).toHaveLength(MAX_REPORT_FINDINGS)
    expect(r.summary.total).toBe(MAX_REPORT_FINDINGS + 5)
    expect(r.notes.join(' ')).toMatch(/Only the 500 most severe of 505/)
    expect(r.session.viewport).toBeNull()
    expect(buildReport({ session: session(), findings: [] }).findings).toEqual([])
  })

  it('turns saved details into one short line and builds safe file names', () => {
    expect(detailLine({ kind: 'metric', metric: 'lcp', value: 5000, rating: 'poor' })).toBe('lcp = 5000 (poor)')
    expect(detailLine({ kind: 'weight', requests: 90, bytes: 4 * 1048576 })).toBe('90 requests, 4.0 MB')
    expect(detailLine({ url: 'https://x.test/a.js' })).toBe('https://x.test/a.js')
    expect(detailLine(null)).toBeNull()
    expect(reportFileName({ session: { url: 'https://we ird/host?x' }, generatedAt: '2026-12-03T10:00:00Z' }, 'pdf')).toMatch(/^browzly-[a-z0-9.-]+-2026-12-03\.pdf$/)
    expect(reportFileName({ session: { url: 'garbage' }, generatedAt: '2026-12-03T10:00:00Z' }, 'json')).toBe('browzly-report-2026-12-03.json')
  })
})

let lastClient
function renderPage(path = '/reports') {
  const qc = (lastClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60000 } } }))
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[path]}><ReportsPage /></MemoryRouter></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  useToastStore.setState({ toasts: [] })
  useAuthStore.setState({ user: { $id: 'u1', name: 'T', email: 't@x.test' }, status: 'authenticated' })
  sessionsApi.listSessions.mockResolvedValue({ rows: [session()], total: 1 })
  api.loadFindings.mockResolvedValue([finding(), finding({ severity: 'warning', title: 'slow' })])
  api.listReports.mockResolvedValue([])
})

describe('ReportsPage', () => {
  it('is a real page: empty states for no sessions and no saved reports', async () => {
    sessionsApi.listSessions.mockResolvedValue({ rows: [], total: 0 })
    renderPage()
    expect(await screen.findByText('No test sessions yet')).toBeInTheDocument()
    expect(await screen.findByText('No saved reports')).toBeInTheDocument()
    expect(screen.queryByText('Not built yet')).not.toBeInTheDocument()
  })

  it('picks up a session saved after the page was first opened (shared history cache is invalidated by new runs)', async () => {
    sessionsApi.listSessions.mockResolvedValue({ rows: [], total: 0 })
    renderPage()
    expect(await screen.findByText('No test sessions yet')).toBeInTheDocument()
    sessionsApi.listSessions.mockResolvedValue({ rows: [session()], total: 1 })
    await lastClient.invalidateQueries({ queryKey: ['history'] }) // what every finished test run does
    expect(await screen.findByLabelText('Test session')).toBeInTheDocument()
  })

  it('previews the chosen session from its real findings, then downloads and keeps a PDF', async () => {
    const user = userEvent.setup()
    const blob = new Blob(['%PDF-1'], { type: 'application/pdf' })
    api.fetchPdf.mockResolvedValue(blob)
    api.saveReport.mockResolvedValue({ $id: 'r1' })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Test session'), 's1')
    expect(await screen.findByTestId('report-total')).toHaveTextContent('2 findings')
    expect(screen.getByText('error: 1')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Download PDF' }))
    await waitFor(() => expect(api.downloadBlob).toHaveBeenCalled())
    const sent = api.fetchPdf.mock.calls[0][0]
    expect(sent).toMatchObject({ session: { url: 'https://a.test/page' }, summary: { total: 2 } })
    expect(api.downloadBlob.mock.calls[0][0]).toBe(blob)
    expect(api.downloadBlob.mock.calls[0][1]).toMatch(/^browzly-a\.test-.*\.pdf$/)
    await waitFor(() => expect(api.saveReport).toHaveBeenCalled())
    expect(api.saveReport.mock.calls[0][0]).toMatchObject({ userId: 'u1', sessionId: 's1', format: 'pdf' })
  })

  it('exports JSON without the server, and skips saving when the copy box is unticked', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Test session'), 's1')
    await user.click(await screen.findByRole('checkbox', { name: /Keep a copy/ }))
    await user.click(screen.getByRole('button', { name: 'Download JSON' }))
    await waitFor(() => expect(api.downloadBlob).toHaveBeenCalled())
    expect(api.fetchPdf).not.toHaveBeenCalled()
    expect(api.saveReport).not.toHaveBeenCalled()
    const blob = api.downloadBlob.mock.calls[0][0]
    expect(blob.type).toBe('application/json')
    const parsed = JSON.parse(await blob.text())
    expect(parsed.findings).toHaveLength(2)
    expect(api.downloadBlob.mock.calls[0][1]).toMatch(/\.json$/)
  })

  it('shows a PDF failure and still works for JSON; a failed copy never blocks the download', async () => {
    const user = userEvent.setup()
    api.fetchPdf.mockRejectedValue(new Error('The report generator is busy.'))
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Test session'), 's1')
    await user.click(await screen.findByRole('button', { name: 'Download PDF' }))
    await waitFor(() => expect(useToastStore.getState().toasts.map((t) => t.message)).toContain('The report generator is busy.'))
    expect(api.downloadBlob).not.toHaveBeenCalled()
    api.saveReport.mockRejectedValue(new Error('storage down'))
    await user.click(screen.getByRole('button', { name: 'Download JSON' }))
    await waitFor(() => expect(api.downloadBlob).toHaveBeenCalled())
    await waitFor(() => expect(useToastStore.getState().toasts.map((t) => t.message)).toContain('The report was downloaded, but saving a copy failed.'))
  })

  it('preselects the session from the link on the findings page', async () => {
    renderPage('/reports?session=s1')
    expect(await screen.findByTestId('report-total')).toBeInTheDocument()
    expect(screen.getByLabelText('Test session')).toHaveValue('s1')
  })

  it('lists saved reports, downloads one, and deletes after confirmation', async () => {
    const user = userEvent.setup()
    api.listReports.mockResolvedValue([{ $id: 'r1', title: 'Browzly report for https://a.test/', format: 'pdf', fileId: 'f1', $createdAt: '2026-12-03T10:00:00.000Z' }])
    api.fetchStoredReport.mockResolvedValue(new Blob(['x']))
    api.removeReport.mockResolvedValue()
    renderPage()
    const list = await screen.findByRole('list', { name: 'Saved reports' })
    await user.click(within(list).getByRole('button', { name: /Download/ }))
    await waitFor(() => expect(api.downloadBlob).toHaveBeenCalled())
    await user.click(within(list).getByRole('button', { name: /Delete Browzly report/ }))
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(api.removeReport).toHaveBeenCalled())
    expect(api.removeReport.mock.calls[0][0].$id).toBe('r1')
  })
})

describe('Settings runners card', () => {
  it('shows each runner with measured availability and engine versions', async () => {
    runnersApi.fetchRunners.mockResolvedValue({ default: 'local', runners: [
      { id: 'local', label: 'Local Playwright browsers', kind: 'local', default: true, available: true, description: 'Free; no external service.', detail: null, engines: [{ id: 'chromium', label: 'Chromium', available: true, version: '159' }, { id: 'webkit', label: 'WebKit', available: false }] },
      { id: 'other', label: 'Other runner', kind: 'remote', default: false, available: false, description: '', detail: 'down', engines: [] },
    ] })
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={qc}><MemoryRouter><SettingsPage /></MemoryRouter></QueryClientProvider>)
    const local = await screen.findByLabelText('Runner Local Playwright browsers')
    expect(within(local).getByText('Available')).toBeInTheDocument()
    expect(within(local).getByText('Default')).toBeInTheDocument()
    expect(within(local).getByText('Chromium: ready (version 159)')).toBeInTheDocument()
    expect(within(local).getByText('WebKit: not installed')).toBeInTheDocument()
    const other = screen.getByLabelText('Runner Other runner')
    expect(within(other).getByText('Unavailable')).toBeInTheDocument()
    expect(within(other).getByText('down')).toBeInTheDocument()
  })
})
