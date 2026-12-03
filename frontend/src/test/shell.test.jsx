import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppShell } from '../components/layout/AppShell'
import { navItems } from '../app/navigation'
import { DashboardPage, FeaturePage } from '../app/lazyPages'
import { ErrorState } from '../components/feedback/ErrorState'
import { EmptyState } from '../components/feedback/EmptyState'
import { useThemeStore } from '../stores/themeStore'
import { useAuthStore } from '../stores/authStore'
import * as dashboardApi from '../features/dashboard/dashboardApi'

vi.mock('../features/dashboard/dashboardApi', async (orig) => ({ ...(await orig()), getDashboardData: vi.fn() }))
vi.mock('../features/auth/authService', () => ({ signOut: vi.fn(), signOutEverywhere: vi.fn() }))

const emptyDashboard = {
  totals: { projects: 0, sessions: 0, completed: 0, failed: 0, javascript: 0, network: 0, css: 0, accessibility: 0 },
  sampleSize: 0, sampleIsPartial: false, websites: 0, avgLoadMs: null, browserUsage: [], trend: [], recentSessions: [], recentProjects: [],
}

beforeEach(() => {
  dashboardApi.getDashboardData.mockResolvedValue(emptyDashboard)
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: query.includes('min-width') ? true : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'ok', uptime: 5 }) })
  useThemeStore.setState({ theme: 'light' })
  useAuthStore.setState({ user: { $id: 'u1', name: 'Ada', email: 'ada@example.com' }, status: 'authenticated', notice: null })
})

function renderAt(path) {
  const router = createMemoryRouter(
    [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: '/testing', element: <h1>Browser Testing</h1> }, // the real page has its own tests
          ...navItems.filter((i) => i.path !== '/' && i.phase).map((i) => ({ path: i.path, element: <FeaturePage item={i} /> })),
        ],
      },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

describe('application shell', () => {
  it('renders every navigation entry', async () => {
    renderAt('/')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    for (const item of navItems) expect(nav).toHaveTextContent(item.label)
  })

  it('navigates and marks the active link', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.click(await screen.findByRole('link', { name: 'Browser Testing' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Browser Testing' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browser Testing' })).toHaveAttribute('aria-current', 'page')
  })

  it('shows the planned-feature state instead of fake data', async () => {
    // every roadmap feature is built now, so the placeholder component is exercised directly
    render(<FeaturePage item={{ label: 'Future feature', description: 'Later.', phase: 99, empty: 'Not built yet.' }} />)
    expect(await screen.findByText('Not built yet')).toBeInTheDocument()
    expect(screen.getByText(/Planned · Phase 99/)).toBeInTheDocument()
  })

  it('toggles and persists the theme', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.click(await screen.findByRole('button', { name: 'Switch to dark theme' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(JSON.parse(localStorage.getItem('browzly-theme')).state.theme).toBe('dark')
    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('reports backend status from the health endpoint', async () => {
    renderAt('/')
    expect(await screen.findByText('Backend online')).toBeInTheDocument()
  })

  it('shows offline when the backend is unreachable', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('network'))
    renderAt('/')
    expect(await screen.findByText('Backend offline')).toBeInTheDocument()
  })
})

describe('dashboard quick start', () => {
  it('rejects invalid URLs', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.type(await screen.findByLabelText('Website URL'), 'ftp://example.com')
    await user.click(screen.getByRole('button', { name: /Start test/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/http:\/\/ or https:\/\//)
  })

  it('requires a value', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.click(await screen.findByRole('button', { name: /Start test/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a website URL')
  })

  it('navigates to browser testing with the URL on success', async () => {
    const user = userEvent.setup()
    const router = renderAt('/')
    await user.type(await screen.findByLabelText('Website URL'), 'https://example.com')
    await user.click(screen.getByRole('button', { name: /Start test/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/testing'))
    expect(router.state.location.search).toContain(encodeURIComponent('https://example.com'))
  })

  it('shows empty states rather than invented metrics', async () => {
    renderAt('/')
    expect(await screen.findByText('No test sessions yet')).toBeInTheDocument()
    expect(screen.getByText('No data yet')).toBeInTheDocument() // only the load-time card has no measurement
    expect(screen.getAllByText('0').length).toBeGreaterThan(5) // real zero counts, not dashes
  })
})

describe('feedback components', () => {
  it('ErrorState exposes an alert and retry action', async () => {
    const onRetry = vi.fn()
    render(<ErrorState message="boom" onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('boom')
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('EmptyState renders title and action', () => {
    render(<EmptyState title="Nothing" description="desc" action={<button>Go</button>} />)
    expect(screen.getByRole('heading', { name: 'Nothing' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go' })).toBeInTheDocument()
  })
})
