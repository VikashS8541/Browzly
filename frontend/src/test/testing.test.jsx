import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import TestingPage from '../features/testing/TestingPage'
import { Toaster } from '../components/feedback/Toaster'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import * as api from '../features/testing/testingApi'
import * as projectsApi from '../features/projects/projectsApi'

vi.mock('../features/testing/testingApi', async (orig) => ({
  ...(await orig()),
  fetchEngines: vi.fn(),
  runTest: vi.fn(),
  saveSession: vi.fn(),
}))
vi.mock('../features/projects/projectsApi', () => ({ listProjectOptions: vi.fn(), listBrowserConfigs: vi.fn() }))

const engines = {
  engines: [
    { id: 'chromium', label: 'Chromium (Playwright build)', available: true, version: '159.0' },
    { id: 'firefox', label: 'Firefox (Playwright build)', available: true, version: '150.0' },
    { id: 'webkit', label: 'WebKit (Playwright build, not Safari)', available: false, error: 'not installed' },
  ],
  host: { platform: 'win32', arch: 'x64' },
}
const okResult = (engine) => ({
  engine, label: `${engine} label`, ok: true, status: 200, statusText: 'OK', title: 'Example Domain', finalUrl: 'https://example.com/',
  browserVersion: '1', viewport: { width: 1366, height: 768 }, timing: { loadMs: 321 }, contentType: 'text/html', requestCount: 3,
  redirects: [{ url: 'http://example.com/', status: 301 }], failedRequests: [], blockedRequests: [], consoleErrors: ['boom'],
  durationMs: 1500, screenshot: { mime: 'image/png', base64: 'AAAA', bytes: 2048, fullPage: false },
})

function renderPage(path = '/testing') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}><TestingPage /><Toaster /></MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useToastStore.setState({ toasts: [] })
  useAuthStore.setState({ user: { $id: 'u1' }, status: 'authenticated' })
  api.fetchEngines.mockResolvedValue(engines)
  api.saveSession.mockResolvedValue({})
  projectsApi.listProjectOptions.mockResolvedValue([{ $id: 'p1', name: 'Shop' }])
  projectsApi.listBrowserConfigs.mockResolvedValue([])
})

describe('TestingPage', () => {
  it('shows real engine availability and disables unavailable ones with the reason', async () => {
    renderPage()
    expect(await screen.findByLabelText(/Firefox/)).toBeEnabled()
    const webkit = screen.getByLabelText(/WebKit/)
    expect(webkit).toBeDisabled()
    expect(screen.getByText(/Not available: not installed/)).toBeInTheDocument()
  })

  it('prefills the URL and project from the query string', async () => {
    renderPage('/testing?url=https%3A%2F%2Fexample.com&project=p1')
    expect(screen.getByLabelText('Website URL')).toHaveValue('https://example.com')
    await waitFor(() => expect(screen.getByLabelText('Project (optional)')).toHaveValue('p1'))
  })

  it('validates the URL before calling the backend', async () => {
    renderPage()
    await screen.findByLabelText(/Firefox/)
    await userEvent.type(screen.getByLabelText('Website URL'), 'javascript:alert(1)')
    await userEvent.click(screen.getByRole('button', { name: /Run test/ }))
    expect(await screen.findByText(/valid http/)).toBeInTheDocument()
    expect(api.runTest).not.toHaveBeenCalled()
  })

  it('runs the selected engines, shows real results and saves the session', async () => {
    api.runTest.mockResolvedValue({ results: [okResult('chromium'), okResult('firefox')], host: { platform: 'win32', arch: 'x64' } })
    renderPage()
    await userEvent.click(await screen.findByLabelText(/Firefox/))
    await userEvent.type(screen.getByLabelText('Website URL'), 'example.com')
    await userEvent.clear(screen.getByLabelText('Website URL'))
    await userEvent.type(screen.getByLabelText('Website URL'), 'https://example.com')
    await userEvent.click(screen.getByRole('button', { name: /Run test/ }))
    expect(await screen.findAllByText('HTTP 200 OK')).toHaveLength(2)
    expect(api.runTest.mock.calls[0][0]).toMatchObject({ url: 'https://example.com/', engines: ['chromium', 'firefox'], viewport: { width: 1366, height: 768 } })
    expect(screen.getAllByText('Example Domain')).toHaveLength(2)
    expect(screen.getByText('2/2 loaded')).toBeInTheDocument()
    expect(api.saveSession).toHaveBeenCalledOnce()
  })

  it('reports a failed engine with its reason and keeps the other result', async () => {
    api.runTest.mockResolvedValue({
      results: [okResult('chromium'), { engine: 'firefox', label: 'Firefox', ok: false, error: { code: 'timeout', message: 'The page did not finish loading in time' } }],
      host: { platform: 'win32', arch: 'x64' },
    })
    renderPage('/testing?url=https%3A%2F%2Fexample.com')
    await userEvent.click(await screen.findByLabelText(/Firefox/))
    await userEvent.click(screen.getByRole('button', { name: /Run test/ }))
    expect(await screen.findByText('The page did not finish loading in time')).toBeInTheDocument()
    expect(screen.getByText('1/2 loaded')).toBeInTheDocument()
  })

  it('shows backend refusals (e.g. SSRF block) clearly', async () => {
    api.runTest.mockRejectedValue(Object.assign(new Error('Private, loopback and reserved IP addresses cannot be tested'), { status: 422 }))
    renderPage('/testing?url=http%3A%2F%2F10.0.0.1')
    await screen.findByLabelText(/Firefox/)
    await userEvent.click(screen.getByRole('button', { name: /Run test/ }))
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent(/cannot be tested/)
  })

  it('warns when the run worked but saving to history failed', async () => {
    api.runTest.mockResolvedValue({ results: [okResult('chromium')], host: { platform: 'win32', arch: 'x64' } })
    api.saveSession.mockRejectedValue(new Error('nope'))
    renderPage('/testing?url=https%3A%2F%2Fexample.com')
    await screen.findByLabelText(/Firefox/)
    await userEvent.click(screen.getByRole('button', { name: /Run test/ }))
    expect(await screen.findByText('HTTP 200 OK')).toBeInTheDocument()
    expect(await screen.findByText(/saving it to History failed/)).toBeInTheDocument()
  })

  it('says so when the backend is unreachable and disables running', async () => {
    api.fetchEngines.mockRejectedValue(new Error('Cannot reach the Browzly backend'))
    renderPage()
    expect(await screen.findByText(/Cannot reach the Browzly backend/, {}, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Run test/ })).toBeDisabled()
  })
})

describe('saveSession summary', () => {
  it('averages load time only over engines that reported one', async () => {
    const { averageLoad } = await vi.importActual('../features/testing/testingApi')
    expect(averageLoad([{ timing: { loadMs: 100 } }, { timing: { loadMs: 300 } }, { ok: false }])).toBe(200)
    expect(averageLoad([{ ok: false }])).toBeNull()
  })
})

describe('saved browser configurations', () => {
  const cfg = (id, name, browsers, width, height) => ({ $id: id, name, config: JSON.stringify({ browsers, viewport: { width, height } }) })

  it('arriving from a project applies its saved configuration: browsers and viewport', async () => {
    projectsApi.listBrowserConfigs.mockResolvedValue([cfg('c1', 'Wide', ['chromium', 'firefox'], 1920, 1080)])
    renderPage('/testing?url=https%3A%2F%2Fexample.com&project=p1&config=c1')
    await waitFor(() => expect(screen.getByLabelText(/Firefox/)).toBeChecked())
    expect(screen.getByLabelText(/Chromium/)).toBeChecked()
    expect(screen.getByLabelText('Viewport')).toHaveValue('1920x1080')
    expect(screen.getByLabelText('Saved configuration')).toHaveValue('c1')
  })

  it('a size that is not a preset becomes a custom size', async () => {
    projectsApi.listBrowserConfigs.mockResolvedValue([cfg('c1', 'Odd', ['firefox'], 1000, 700)])
    renderPage('/testing?project=p1&config=c1')
    await waitFor(() => expect(screen.getByLabelText('Viewport')).toHaveValue('custom'))
    expect(screen.getByLabelText(/Firefox/)).toBeChecked()
    expect(screen.getByLabelText(/Chromium/)).not.toBeChecked()
    expect(screen.getByDisplayValue('1000')).toBeInTheDocument()
    expect(screen.getByDisplayValue('700')).toBeInTheDocument()
  })

  it('the selector applies another configuration, and "Current settings" leaves things as they are', async () => {
    projectsApi.listBrowserConfigs.mockResolvedValue([cfg('c1', 'Wide', ['chromium'], 1920, 1080), cfg('c2', 'Phone', ['firefox'], 390, 844)])
    const user = userEvent.setup()
    renderPage('/testing?project=p1')
    const select = await screen.findByLabelText('Saved configuration')
    expect(select).toHaveValue('') // nothing applied unless asked
    await user.selectOptions(select, 'c2')
    expect(screen.getByLabelText(/Firefox/)).toBeChecked()
    expect(screen.getByLabelText('Viewport')).toHaveValue('390x844')
    await user.selectOptions(select, '')
    expect(screen.getByLabelText('Viewport')).toHaveValue('390x844')
  })

  it('an unavailable engine in a saved configuration is not silently run', async () => {
    projectsApi.listBrowserConfigs.mockResolvedValue([cfg('c1', 'All', ['chromium', 'webkit'], 1366, 768)])
    renderPage('/testing?project=p1&config=c1')
    expect(await screen.findByLabelText(/WebKit/)).toBeDisabled()
  })

  it('without a project there is no configuration selector and nothing is fetched', async () => {
    renderPage('/testing')
    await screen.findByLabelText(/Firefox/)
    expect(screen.queryByLabelText('Saved configuration')).not.toBeInTheDocument()
    expect(projectsApi.listBrowserConfigs).not.toHaveBeenCalled()
  })

  it('a missing or deleted configuration id is ignored', async () => {
    projectsApi.listBrowserConfigs.mockResolvedValue([cfg('c1', 'Wide', ['firefox'], 1920, 1080)])
    renderPage('/testing?project=p1&config=gone')
    await screen.findByLabelText('Saved configuration')
    expect(screen.getByLabelText(/Firefox/)).not.toBeChecked()
    expect(screen.getByLabelText('Viewport')).toHaveValue('1366x768')
  })
})
