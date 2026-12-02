import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import ResponsivePage from '../features/responsive/ResponsivePage'
import VisualPage from '../features/visual/VisualPage'
import { DiffViewer } from '../features/visual/DiffViewer'
import { pngSize } from '../features/visual/visualApi'
import { verdict } from '../features/visual/visualView'
import { buildViewports, customItem, DEFAULT_SELECTION, MAX_VIEWPORTS, PRESETS, profileItem, summarizeEngine, toFindingResults, validateCustom } from '../features/responsive/viewports'
import { useAuthStore } from '../stores/authStore'
import * as testingApi from '../features/testing/testingApi'
import * as respApi from '../features/responsive/responsiveApi'
import * as visualApi from '../features/visual/visualApi'
import * as projectsApi from '../features/projects/projectsApi'

vi.mock('../features/testing/testingApi', async (orig) => ({ ...(await orig()), fetchEngines: vi.fn(), runTest: vi.fn(), saveSession: vi.fn() }))
vi.mock('../features/responsive/responsiveApi', () => ({ fetchProfiles: vi.fn(), runResponsive: vi.fn(), saveResponsiveRun: vi.fn() }))
vi.mock('../features/projects/projectsApi', () => ({ listProjectOptions: vi.fn() }))
vi.mock('../features/visual/visualApi', async (orig) => ({
  ...(await orig()),
  compareImages: vi.fn(), listBaselines: vi.fn(), listComparisons: vi.fn(), listScreenshotsById: vi.fn(),
  saveBaseline: vi.fn(), saveComparison: vi.fn(), fetchStoredPng: vi.fn(), deleteBaseline: vi.fn(), deleteComparison: vi.fn(),
}))

// 1x1 PNG, real header: width/height are read from it
const PNG_1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const engines = { engines: [
  { id: 'chromium', label: 'Chromium (Playwright build)', available: true, version: '1' },
  { id: 'firefox', label: 'Firefox (Playwright build)', available: true, version: '1' },
  { id: 'webkit', label: 'WebKit (Playwright build, not Safari)', available: false, error: 'x' },
], host: {} }

function renderPage(Page) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter><Page /></MemoryRouter></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ user: { $id: 'u1', name: 'T', email: 't@x.test' }, status: 'authenticated' })
  testingApi.fetchEngines.mockResolvedValue(engines)
  projectsApi.listProjectOptions.mockResolvedValue([])
  respApi.fetchProfiles.mockResolvedValue({ profiles: [{ id: 'iphone-13', label: 'iPhone 13', kind: 'phone', width: 390, height: 664, deviceScaleFactor: 3, isMobile: true, hasTouch: true }] })
  visualApi.listBaselines.mockResolvedValue([])
  visualApi.listComparisons.mockResolvedValue([])
  visualApi.listScreenshotsById.mockResolvedValue(new Map())
})

describe('viewports helpers', () => {
  it('builds request viewports and swaps only rotatable items in landscape', () => {
    const items = PRESETS.filter((p) => ['p-1366', 'p-390'].includes(p.id))
    expect(buildViewports(items, false).map((v) => [v.width, v.height])).toEqual([[1366, 768], [390, 844]])
    const land = buildViewports(items, true)
    expect(land.map((v) => [v.width, v.height])).toEqual([[1366, 768], [844, 390]])
    expect(land[1].id).toBe('p-390-l')
    expect(land[1].label).toContain('landscape')
  })
  it('carries the device profile id and validates custom sizes', () => {
    const p = profileItem({ id: 'iphone-13', label: 'iPhone 13', kind: 'phone', width: 390, height: 664, deviceScaleFactor: 3 })
    expect(buildViewports([p], false)[0]).toMatchObject({ profileId: 'iphone-13', width: 390 })
    expect(validateCustom('100', '800')).toMatch(/200 to 4000/)
    expect(validateCustom('abc', '800')).toMatch(/whole numbers/)
    expect(validateCustom('800', '600')).toBe('')
    expect(customItem(800, 600).id).toBe('c-800x600')
    expect(DEFAULT_SELECTION.length).toBeLessThanOrEqual(MAX_VIEWPORTS)
  })
  it('summarises an engine and turns viewport issues into findings', () => {
    const r = { engine: 'chromium', viewports: [
      { ok: true, layout: { scrollWidth: 700, viewportWidth: 390 }, issues: [{ title: 'a' }, { title: 'b' }] },
      { ok: true, layout: { scrollWidth: 1280, viewportWidth: 1280 }, issues: [] },
      { ok: false, error: {}, issues: [] },
    ] }
    expect(summarizeEngine(r)).toEqual({ total: 3, failed: 1, overflow: 1, withIssues: 1, clean: 1 })
    expect(toFindingResults([r])[0].diagnostics.issues).toHaveLength(2)
  })
})

describe('visual helpers', () => {
  it('reads PNG dimensions from the header and rejects other data', () => {
    expect(pngSize(PNG_1x1)).toEqual({ width: 1, height: 1 })
    expect(pngSize(btoa('not a png file at all, really not')) ).toBeNull()
  })
  it('words the verdict against the tolerance', () => {
    expect(verdict(0, 0.5).label).toBe('Identical')
    expect(verdict(0.4, 0.5).label).toBe('Within tolerance')
    expect(verdict(1, 0.5)).toMatchObject({ label: 'Differs', tone: 'warning' })
    expect(verdict(12, 0.5)).toMatchObject({ label: 'Differs', tone: 'danger' })
  })
})

describe('DiffViewer', () => {
  const result = { width: 200, height: 100, diffPercent: 1, diffPixels: 200, sizeMismatch: { a: { width: 200, height: 100 }, b: { width: 200, height: 80 } }, regions: [{ x: 10, y: 20, width: 32, height: 32, diffPixels: 200 }], diff: { mime: 'image/png', base64: PNG_1x1 } }
  it('switches modes, marks regions and warns about a size mismatch', async () => {
    const user = userEvent.setup()
    render(<DiffViewer a={{ label: 'Chromium', b64: PNG_1x1 }} b={{ label: 'Firefox', b64: PNG_1x1 }} result={result} />)
    expect(screen.getByAltText(/Pixel differences/)).toBeInTheDocument()
    expect(screen.getByTestId('region-box-0')).toHaveStyle({ left: '5%', top: '20%' })
    expect(screen.getByRole('status')).toHaveTextContent(/differ in size/)
    await user.click(screen.getByRole('button', { name: 'Side by side' }))
    expect(screen.getByAltText('Screenshot: Chromium')).toBeInTheDocument()
    expect(screen.getByAltText('Screenshot: Firefox')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Overlay slider' }))
    expect(screen.getByLabelText('Overlay position')).toHaveValue('50')
    await user.click(screen.getByRole('button', { name: /32×32/ }))
    expect(screen.getByRole('button', { name: 'Differences' })).toHaveAttribute('aria-pressed', 'true')
  })
})

const vpOk = (id, label, over = {}) => ({ id, label, width: 390, height: 844, ok: true, status: 200, notes: [], screenshot: { mime: 'image/jpeg', base64: 'AAAA', bytes: 3, width: 390, height: 844, fullPage: false }, layout: { scrollWidth: 390, viewportWidth: 390, overflow: [], smallTargets: { count: 0, sample: [] }, smallText: { count: 0, sample: [] } }, issues: [], ...over })

describe('ResponsivePage', () => {
  it('validates before running, then shows real results with problems highlighted', async () => {
    const user = userEvent.setup()
    respApi.runResponsive.mockResolvedValue({
      url: 'https://a.test/', host: {}, results: [{ engine: 'chromium', label: 'Chromium (Playwright build)', viewports: [
        vpOk('p-390', 'Phone 390 · 390×844', { layout: { scrollWidth: 700, viewportWidth: 390, overflow: [{ selector: 'div.wide', over: 310 }], smallTargets: { count: 0, sample: [] }, smallText: { count: 0, sample: [] } }, issues: [{ category: 'css', severity: 'error', title: 'Horizontal scroll at 390 x 844: page is 700px wide in a 390px viewport', count: 1, details: { culprits: [{ selector: 'div.wide', over: 310 }] } }] }),
        vpOk('p-1366', 'Laptop 1366 · 1366×768'),
        vpOk('p-768', 'Tablet 768', { ok: false, error: { code: 'timeout', message: 'This viewport did not finish in time' } }),
      ] }],
    })
    respApi.saveResponsiveRun.mockResolvedValue({ sessionId: 's9', findings: { saved: 1, dropped: 0 } })
    renderPage(ResponsivePage)
    await user.click(await screen.findByRole('button', { name: 'Run responsive test' }))
    expect(await screen.findByText('Enter a valid http:// or https:// URL')).toBeInTheDocument()
    expect(respApi.runResponsive).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Website URL'), 'https://a.test')
    await screen.findByRole('button', { name: /iPhone 13/ }) // profiles loaded
    await user.click(screen.getByRole('button', { name: /iPhone 13/ }))
    await user.click(screen.getByRole('checkbox', { name: /Landscape/ }))
    await user.click(screen.getByRole('button', { name: 'Run responsive test' }))

    await waitFor(() => expect(respApi.runResponsive).toHaveBeenCalled())
    const body = respApi.runResponsive.mock.calls[0][0]
    expect(body).toMatchObject({ url: 'https://a.test/', engines: ['chromium'], fullPage: true })
    expect(body.viewports.map((v) => v.id)).toEqual(['p-1366', 'p-768-l', 'p-390-l', 'd-iphone-13-l'])
    expect(body.viewports.find((v) => v.id === 'd-iphone-13-l')).toMatchObject({ profileId: 'iphone-13', width: 664, height: 390 })

    expect(await screen.findByTestId('resp-With horizontal scroll')).toHaveTextContent('1')
    expect(screen.getByTestId('resp-Failed to load')).toHaveTextContent('1')
    expect(screen.getByText(/Horizontal scroll at 390/)).toBeInTheDocument()
    expect(screen.getByText(/Widest: div.wide/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Saved findings' })).toHaveAttribute('href', '/history/s9')
    await user.click(screen.getByRole('checkbox', { name: /Only show viewports with problems/ }))
    expect(screen.queryByLabelText('Viewport Laptop 1366 · 1366×768')).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Viewport Tablet 768/)).toHaveTextContent('did not finish in time')
  })

  it('rejects an invalid custom size and caps the selection at 8', async () => {
    const user = userEvent.setup()
    renderPage(ResponsivePage)
    await screen.findByRole('button', { name: 'Run responsive test' })
    await user.type(screen.getByLabelText('Custom width'), '100')
    await user.type(screen.getByLabelText('Custom height'), '800')
    await user.click(screen.getByRole('button', { name: /Add size/ }))
    expect(screen.getByRole('alert')).toHaveTextContent(/200 to 4000/)
    for (const p of PRESETS) {
      const b = screen.getByRole('button', { name: new RegExp(`^${p.label}`) })
      if (b.getAttribute('aria-pressed') === 'false') await user.click(b)
    }
    await user.click(screen.getByRole('button', { name: /iPhone 13/ }))
    expect(screen.getByText('8/8 selected')).toBeInTheDocument()
  })
})

describe('VisualPage', () => {
  const diff = (over = {}) => ({ width: 100, height: 100, diffPixels: 50, diffPercent: 0.5, sizeMismatch: null, regions: [], diff: { mime: 'image/png', base64: PNG_1x1 }, ...over })
  const run = (engine, ok = true) => ({ engine, label: engine, ok, ...(ok ? { screenshot: { mime: 'image/png', base64: PNG_1x1, bytes: 1 } } : { error: { message: 'boom' } }) })

  it('captures in two engines, compares against the reference and saves a baseline', async () => {
    const user = userEvent.setup()
    testingApi.runTest.mockResolvedValue({ results: [run('chromium'), run('firefox')], host: {} })
    visualApi.compareImages.mockResolvedValue(diff({ diffPercent: 3.2, regions: [{ x: 0, y: 0, width: 32, height: 32, diffPixels: 20 }] }))
    visualApi.saveBaseline.mockResolvedValue({})
    renderPage(VisualPage)
    await screen.findByRole('button', { name: 'Capture and compare' })
    await user.type(screen.getByLabelText('Website URL'), 'https://a.test')
    await user.click(screen.getByRole('button', { name: 'Capture and compare' }))
    expect(await screen.findByLabelText('Chromium vs Firefox')).toBeInTheDocument()
    expect(testingApi.runTest.mock.calls[0][0]).toMatchObject({ engines: ['chromium', 'firefox'], fullPage: true, viewport: { width: 1366, height: 768 } })
    expect(visualApi.compareImages).toHaveBeenCalledWith(PNG_1x1, PNG_1x1, 0.1)
    const card = screen.getByLabelText('Chromium vs Firefox')
    expect(within(card).getByTestId('diff-percent')).toHaveTextContent('3.2% of pixels differ')
    expect(within(card).getByText('Differs')).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: /Save Chromium as baseline/ }))
    await waitFor(() => expect(visualApi.saveBaseline).toHaveBeenCalled())
    expect(visualApi.saveBaseline.mock.calls[0][0]).toMatchObject({ userId: 'u1', engine: 'chromium', fullPage: true, url: 'https://a.test/' })
  })

  it('explains that one engine alone cannot be compared, and rejects bad input', async () => {
    const user = userEvent.setup()
    renderPage(VisualPage)
    await screen.findByRole('button', { name: 'Capture and compare' })
    await user.click(screen.getByRole('button', { name: 'Capture and compare' }))
    expect(await screen.findByText('Enter a valid http:// or https:// URL')).toBeInTheDocument()
    testingApi.runTest.mockResolvedValue({ results: [run('chromium'), run('firefox', false)], host: {} })
    await user.type(screen.getByLabelText('Website URL'), 'https://a.test')
    await user.click(screen.getByRole('button', { name: 'Capture and compare' }))
    expect(await screen.findByText(/Only one browser produced a screenshot/)).toBeInTheDocument()
    expect(visualApi.compareImages).not.toHaveBeenCalled()
  })

  it('re-tests a saved baseline against the live page', async () => {
    const user = userEvent.setup()
    const baseline = { $id: 'b1', sessionId: 's1', fileId: 'f1', browser: 'chromium', width: 100, height: 100, fullPage: true, $createdAt: new Date().toISOString(), metadata: JSON.stringify({ kind: 'baseline', name: 'Home', url: 'https://a.test/', viewport: { width: 1366, height: 768 } }) }
    visualApi.listBaselines.mockResolvedValue([baseline])
    visualApi.fetchStoredPng.mockResolvedValue(PNG_1x1)
    testingApi.runTest.mockResolvedValue({ results: [run('chromium')], host: {} })
    visualApi.compareImages.mockResolvedValue(diff({ diffPercent: 0, diffPixels: 0 }))
    renderPage(VisualPage)
    await user.click(await screen.findByRole('button', { name: /Re-test now/ }))
    const card = await screen.findByLabelText('Baseline “Home” vs now')
    expect(within(card).getByText('Identical')).toBeInTheDocument()
    expect(testingApi.runTest.mock.calls[0][0]).toMatchObject({ url: 'https://a.test/', engines: ['chromium'], viewport: { width: 1366, height: 768 }, fullPage: true })
  })

  it('asks before deleting a baseline, then deletes it', async () => {
    const user = userEvent.setup()
    const baseline = { $id: 'b1', sessionId: 's1', fileId: 'f1', browser: 'chromium', width: 100, height: 100, fullPage: false, $createdAt: new Date().toISOString(), metadata: JSON.stringify({ kind: 'baseline', name: 'Home', url: 'https://a.test/', viewport: { width: 1, height: 1 } }) }
    visualApi.listBaselines.mockResolvedValue([baseline])
    visualApi.deleteBaseline.mockResolvedValue()
    renderPage(VisualPage)
    await user.click(await screen.findByRole('button', { name: 'Delete baseline Home' }))
    expect(await screen.findByText(/This cannot be undone/)).toBeInTheDocument()
    expect(visualApi.deleteBaseline).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(visualApi.deleteBaseline).toHaveBeenCalled())
  })
})
