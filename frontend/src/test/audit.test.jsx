import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import AccessibilityPage from '../features/audit/AccessibilityPage'
import PerformancePage from '../features/audit/PerformancePage'
import { filterViolations, formatMetric, tagLabels, typeRows } from '../features/audit/auditView'
import { useAuditStore } from '../stores/auditStore'
import { useAuthStore } from '../stores/authStore'
import * as testingApi from '../features/testing/testingApi'
import * as auditApi from '../features/audit/auditApi'

vi.mock('../features/testing/testingApi', async (orig) => ({ ...(await orig()), fetchEngines: vi.fn() }))
vi.mock('../features/audit/auditApi', () => ({ runAudit: vi.fn(), saveAuditRun: vi.fn() }))

const engines = { engines: [
  { id: 'chromium', label: 'Chromium (Playwright build)', available: true, version: '1' },
  { id: 'firefox', label: 'Firefox (Playwright build)', available: true, version: '1' },
], host: {} }

const violation = (over = {}) => ({ id: 'image-alt', impact: 'critical', help: 'Images must have alternative text', description: 'Ensures img elements have alt text', helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt', tags: ['wcag2a', 'wcag111'], count: 2, nodes: [{ target: 'img.hero', html: '<img src="a.png">', summary: 'Fix any of the following' }], ...over })
const a11yResult = (engine, over = {}) => ({
  engine, label: `${engine} label`, ok: true, status: 200, issues: [],
  accessibility: { version: '4.14.1', violations: [violation(), violation({ id: 'color-contrast', impact: 'serious', help: 'Elements must meet minimum colour contrast', count: 5, tags: ['wcag2aa'], helpUrl: null })], incomplete: [{ id: 'aria-valid', impact: null, help: 'Check ARIA', count: 1 }], passes: 30, inapplicable: 12, totals: { rules: 2, elements: 7, byImpact: { critical: 1, serious: 1 } } },
  ...over,
})
const perfResult = (engine, over = {}) => ({
  engine, label: `${engine} label`, ok: true, status: 200, issues: [],
  performance: {
    metrics: { ttfb: 120, fcp: 900, lcp: 3200, cls: 0.02, tbt: null },
    ratings: { ttfb: 'good', fcp: 'good', lcp: 'needs-improvement', cls: 'good', tbt: null },
    unsupported: ['longtask'], lcpElement: { tag: 'img', size: 40000 }, timing: { loadMs: 1500 }, longTasks: null, dom: { nodes: 321 }, memory: null,
    resources: { totals: { requests: 12, bytes: 204800, failed: 1 }, byType: { script: { count: 3, bytes: 150000 }, image: { count: 4, bytes: 50000 } }, dropped: 0,
      biggest: [{ url: 'https://a.test/big.js?x=1', type: 'script', size: 120000, durationMs: 80 }], slowest: [{ url: 'https://a.test/slow.json', type: 'fetch', size: 10, durationMs: 2500 }] },
  },
  ...over,
})
const publish = (checks, results) => useAuditStore.getState().setRun({ url: 'https://a.test/', checks, out: { url: 'https://a.test/', checks, results, host: { platform: 'win32', arch: 'x64', axe: '4.14.1' } }, sessionId: 's5', at: 1 })

function renderPage(Page) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter><Page /></MemoryRouter></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuditStore.getState().clear()
  useAuthStore.setState({ user: { $id: 'u1', name: 'T', email: 't@x.test' }, status: 'authenticated' })
  testingApi.fetchEngines.mockResolvedValue(engines)
})

describe('auditView helpers', () => {
  it('filters violations by impact and text', () => {
    const v = [violation(), violation({ id: 'color-contrast', impact: 'serious', help: 'Colour contrast' })]
    expect(filterViolations(v, { impact: 'serious' })).toHaveLength(1)
    expect(filterViolations(v, { text: 'COLOUR' })).toHaveLength(1)
    expect(filterViolations(v, {})).toHaveLength(2)
  })
  it('turns axe tags into readable standards', () => {
    expect(tagLabels(['wcag2a', 'wcag21aa', 'wcag143', 'best-practice', 'cat.color'])).toEqual(['WCAG 2 A', 'WCAG 2.1 AA', 'Best practice'])
  })
  it('formats metrics and sorts resource types by size', () => {
    expect(formatMetric('ms', null)).toBe('—')
    expect(formatMetric('ms', 420.4)).toBe('420 ms')
    expect(formatMetric('ms', 2500)).toBe('2.50 s')
    expect(formatMetric('cls', 0.1234)).toBe('0.123')
    const rows = typeRows({ image: { count: 1, bytes: 100 }, script: { count: 2, bytes: 300 } })
    expect(rows[0]).toMatchObject({ type: 'script', share: 0.75 })
  })
})

describe('AccessibilityPage', () => {
  it('shows an honest empty state, validates, and starts an audit with only the accessibility check', async () => {
    const user = userEvent.setup()
    auditApi.runAudit.mockResolvedValue({ url: 'https://a.test/', checks: ['accessibility'], results: [a11yResult('chromium')], host: {} })
    auditApi.saveAuditRun.mockResolvedValue({ sessionId: 's1', findings: { saved: 2, dropped: 0 } })
    renderPage(AccessibilityPage)
    expect(await screen.findByText('No scan yet')).toBeInTheDocument()
    await screen.findByRole('checkbox', { name: /Chromium/ })
    await user.click(screen.getByRole('button', { name: 'Scan for accessibility issues' }))
    expect(await screen.findByText('Enter a valid http:// or https:// URL')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Website URL'), 'https://a.test')
    await user.click(screen.getByRole('button', { name: 'Scan for accessibility issues' }))
    await waitFor(() => expect(auditApi.runAudit).toHaveBeenCalled())
    expect(auditApi.runAudit.mock.calls[0][0]).toMatchObject({ url: 'https://a.test/', engines: ['chromium'], checks: ['accessibility'], viewport: { width: 1366, height: 768 } })
    expect(await screen.findByTestId('a11y-Rules failed')).toHaveTextContent('2')
    expect(auditApi.saveAuditRun).toHaveBeenCalled()
  })

  it('lists real violations with impact, elements and a vetted help link, and filters them', async () => {
    publish(['accessibility'], [a11yResult('chromium'), a11yResult('firefox', { accessibility: { ...a11yResult('x').accessibility, violations: [violation()], totals: { rules: 1, elements: 2, byImpact: { critical: 1 } } } })])
    const user = userEvent.setup()
    renderPage(AccessibilityPage)
    expect(await screen.findByText('Images must have alternative text')).toBeInTheDocument()
    expect(screen.getByTestId('a11y-Elements affected')).toHaveTextContent('7')
    expect(screen.getByTestId('a11y-Need review')).toHaveTextContent('1')
    expect(screen.getByText('Needs manual review (1)')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /How to fix/ })
    expect(link).toHaveAttribute('href', expect.stringContaining('dequeuniversity.com'))
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(screen.getByRole('link', { name: 'Saved findings' })).toHaveAttribute('href', '/history/s5')
    await user.selectOptions(screen.getByLabelText('Filter by impact'), 'serious')
    expect(screen.queryByText('Images must have alternative text')).not.toBeInTheDocument()
    expect(screen.getByText('Elements must meet minimum colour contrast')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Filter by impact'), 'all')
    await user.click(screen.getByRole('tab', { name: 'firefox label' }))
    expect(screen.getByTestId('a11y-Rules failed')).toHaveTextContent('1')
    expect(screen.queryByText('Elements must meet minimum colour contrast')).not.toBeInTheDocument()
  })

  it('says so, without overclaiming, when there are no violations', async () => {
    publish(['accessibility'], [a11yResult('chromium', { accessibility: { ...a11yResult('x').accessibility, violations: [], incomplete: [], totals: { rules: 0, elements: 0, byImpact: {} } } })])
    renderPage(AccessibilityPage)
    expect(await screen.findByText(/found no violations. This does not prove the page is accessible/)).toBeInTheDocument()
  })

  it('shows an engine failure instead of hiding it', async () => {
    publish(['accessibility'], [a11yResult('chromium'), { engine: 'firefox', label: 'Firefox label', ok: false, error: { code: 'timeout', message: 'The audit did not finish in time' }, issues: [] }])
    renderPage(AccessibilityPage)
    expect(await screen.findByRole('alert')).toHaveTextContent('Firefox label: The audit did not finish in time')
  })
})

describe('PerformancePage', () => {
  it('shows metrics with ratings, "Not reported" for unmeasured ones, and the lab-data caveat', async () => {
    publish(['performance'], [perfResult('chromium')])
    renderPage(PerformancePage)
    expect(await screen.findByTestId('perf-lcp')).toHaveTextContent('3.20 s')
    expect(within(screen.getByLabelText('Largest Contentful Paint')).getByText('Needs improvement')).toBeInTheDocument()
    expect(screen.getByTestId('perf-tbt')).toHaveTextContent('—')
    expect(within(screen.getByLabelText('Total Blocking Time (estimate)')).getByText('Not reported')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/does not expose: longtask/)
    expect(screen.getByText(/lab data from a single load on the Browzly server/)).toBeInTheDocument()
    expect(screen.getByTestId('perf-Requests')).toHaveTextContent('12')
    expect(screen.getByTestId('perf-Downloaded')).toHaveTextContent('200 kB')
    expect(screen.getByTestId('perf-DOM elements')).toHaveTextContent('321')
    const types = screen.getByRole('list', { name: 'Downloads by type' })
    expect(within(types).getAllByRole('listitem')[0]).toHaveTextContent('script')
    expect(screen.getByText('big.js')).toBeInTheDocument()
    expect(screen.getByText('slow.json')).toBeInTheDocument()
  })

  it('starts a performance-only audit', async () => {
    const user = userEvent.setup()
    auditApi.runAudit.mockResolvedValue({ url: 'https://a.test/', checks: ['performance'], results: [perfResult('chromium')], host: {} })
    auditApi.saveAuditRun.mockRejectedValue(new Error('no'))
    renderPage(PerformancePage)
    expect(await screen.findByText('No measurement yet')).toBeInTheDocument()
    await screen.findByRole('checkbox', { name: /Chromium/ })
    await user.type(screen.getByLabelText('Website URL'), 'https://a.test')
    await user.click(screen.getByRole('button', { name: 'Measure performance' }))
    await waitFor(() => expect(auditApi.runAudit).toHaveBeenCalled())
    expect(auditApi.runAudit.mock.calls[0][0].checks).toEqual(['performance'])
    expect(await screen.findByTestId('perf-ttfb')).toHaveTextContent('120 ms') // a saving failure never hides the real result
  })
})
