import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from '../stores/authStore'
import DashboardPage from '../features/dashboard/DashboardPage'
import * as dashboardApi from '../features/dashboard/dashboardApi'

vi.mock('../features/dashboard/dashboardApi', async (orig) => ({ ...(await orig()), getDashboardData: vi.fn() }))
vi.mock('../features/dashboard/TrendChart', () => ({ default: ({ data }) => <div data-testid="trend">{data.length} days</div> }))

const base = {
  totals: { projects: 0, sessions: 0, completed: 0, failed: 0, javascript: 0, network: 0, css: 0, accessibility: 0 },
  sampleSize: 0, sampleIsPartial: false, websites: 0, avgLoadMs: null, browserUsage: [], trend: [],
  recentSessions: [], recentProjects: [],
}

function renderDash() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><DashboardPage /></MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ user: { $id: 'u1', name: 'Ada', email: 'a@example.com' }, status: 'authenticated' })
})

describe('dashboard', () => {
  it('shows a loading state, then the empty state with a way to start', async () => {
    dashboardApi.getDashboardData.mockResolvedValue(base)
    renderDash()
    expect(await screen.findByText('No test sessions yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start your first test' })).toHaveAttribute('href', '/testing')
    expect(screen.getAllByText('No data yet').length).toBeGreaterThan(0)
    expect(screen.queryByTestId('trend')).not.toBeInTheDocument()
  })

  it('shows real totals, browser usage, trend and recent items', async () => {
    dashboardApi.getDashboardData.mockResolvedValue({
      ...base,
      totals: { projects: 2, sessions: 7, completed: 5, failed: 2, javascript: 11, network: 4, css: 3, accessibility: 9 },
      websites: 3, avgLoadMs: 1850,
      browserUsage: [{ id: 'chromium', label: 'Chromium', count: 6 }, { id: 'webkit', label: 'WebKit', count: 1 }],
      trend: new Array(14).fill({}),
      recentSessions: [{ $id: 's1', url: 'https://example.com', status: 'completed', browsers: ['chromium'], $createdAt: '2026-12-02T10:00:00Z' }],
      recentProjects: [{ $id: 'p1', name: 'Shop', $updatedAt: '2026-12-02T10:00:00Z' }],
    })
    renderDash()
    expect(await screen.findByText('1850 ms')).toBeInTheDocument()
    for (const v of ['7', '5', '11', '9']) expect(screen.getAllByText(v).length).toBeGreaterThan(0)
    expect(await screen.findByTestId('trend')).toHaveTextContent('14 days')
    expect(screen.getAllByText('Chromium').length).toBeGreaterThan(0)
    expect(screen.getAllByText('https://example.com').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/projects/p1')
    expect(screen.queryByText('No test sessions yet')).not.toBeInTheDocument()
  })

  it('discloses when metrics come from a partial sample', async () => {
    dashboardApi.getDashboardData.mockResolvedValue({
      ...base, totals: { ...base.totals, sessions: 250 }, sampleSize: 100, sampleIsPartial: true, websites: 12,
      trend: new Array(14).fill({}), browserUsage: [{ id: 'chromium', label: 'Chromium', count: 1 }],
    })
    renderDash()
    expect(await screen.findByText('From your latest 100 sessions')).toBeInTheDocument()
  })

  it('shows an error with retry when loading fails', async () => {
    dashboardApi.getDashboardData.mockRejectedValue(new Error('boom'))
    renderDash()
    expect(await screen.findByRole('alert')).toHaveTextContent('boom')
    expect(screen.getByRole('button', { name: /Try again/ })).toBeInTheDocument()
  })
})
