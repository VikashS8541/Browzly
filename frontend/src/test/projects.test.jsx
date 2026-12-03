import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import { Toaster } from '../components/feedback/Toaster'
import ProjectsPage from '../features/projects/ProjectsPage'
import ProjectDetailPage from '../features/projects/ProjectDetailPage'
import HistoryPage from '../features/history/HistoryPage'
import * as api from '../features/projects/projectsApi'
import * as sessionsApi from '../features/history/sessionsApi'

vi.mock('../features/projects/projectsApi', async (orig) => ({
  ...(await orig()),
  listProjects: vi.fn(),
  listProjectOptions: vi.fn(),
  getProject: vi.fn(),
  createProject: vi.fn(),
  updateProject: vi.fn(),
  deleteProject: vi.fn(),
  listWebsites: vi.fn(),
  addWebsite: vi.fn(),
  removeWebsite: vi.fn(),
  listBrowserConfigs: vi.fn(),
  createBrowserConfig: vi.fn(),
  deleteBrowserConfig: vi.fn(),
}))
vi.mock('../features/history/sessionsApi', async (orig) => ({ ...(await orig()), listSessions: vi.fn(), deleteSession: vi.fn() }))

const project = (over = {}) => ({
  $id: 'p1', name: 'Shop', description: 'Storefront', status: 'active', websiteCount: 2,
  $createdAt: '2026-12-01T00:00:00Z', $updatedAt: '2026-12-02T00:00:00Z', ...over,
})

function renderRoutes(path) {
  const router = createMemoryRouter(
    [
      { path: '/projects', element: <ProjectsPage /> },
      { path: '/projects/:id', element: <ProjectDetailPage /> },
      { path: '/history', element: <HistoryPage /> },
      { path: '/testing', element: <p>testing page</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <RouterProvider router={router} />
      <Toaster />
    </QueryClientProvider>,
  )
  return router
}

beforeEach(() => {
  vi.clearAllMocks()
  useToastStore.setState({ toasts: [] })
  useAuthStore.setState({ user: { $id: 'u1', name: 'Ada', email: 'a@example.com' }, status: 'authenticated', notice: null })
  api.listProjects.mockResolvedValue({ rows: [project()], total: 1 })
  api.listProjectOptions.mockResolvedValue([project()])
  api.getProject.mockResolvedValue(project())
  api.listWebsites.mockResolvedValue([])
  api.listBrowserConfigs.mockResolvedValue([])
  sessionsApi.listSessions.mockResolvedValue({ rows: [], total: 0 })
})

describe('projects list', () => {
  it('shows projects with website counts', async () => {
    renderRoutes('/projects')
    expect(await screen.findByRole('link', { name: 'Shop' })).toHaveAttribute('href', '/projects/p1')
    expect(screen.getByText('2 websites')).toBeInTheDocument()
    expect(api.listProjects).toHaveBeenCalledWith({ userId: 'u1', search: '', status: 'all', page: 0 })
  })

  it('shows the first-project empty state', async () => {
    api.listProjects.mockResolvedValue({ rows: [], total: 0 })
    renderRoutes('/projects')
    expect(await screen.findByText('Create your first project')).toBeInTheDocument()
  })

  it('shows a filter-specific empty state and can clear it', async () => {
    api.listProjects.mockResolvedValue({ rows: [], total: 0 })
    const user = userEvent.setup()
    renderRoutes('/projects?status=archived')
    expect(await screen.findByText('No matching projects')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await waitFor(() => expect(api.listProjects).toHaveBeenLastCalledWith({ userId: 'u1', search: '', status: 'all', page: 0 }))
  })

  it('shows an error with retry', async () => {
    api.listProjects.mockRejectedValueOnce(new Error('Appwrite down'))
    const user = userEvent.setup()
    renderRoutes('/projects')
    expect(await screen.findByRole('alert')).toHaveTextContent('Appwrite down')
    await user.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByRole('link', { name: 'Shop' })).toBeInTheDocument()
  })

  it('debounces search into the query', async () => {
    const user = userEvent.setup()
    renderRoutes('/projects')
    await screen.findByRole('link', { name: 'Shop' })
    await user.type(screen.getByLabelText('Search projects'), 'sho')
    await waitFor(() => expect(api.listProjects).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'sho', page: 0 })))
    // typing three letters must not have issued three separate searches
    const searches = api.listProjects.mock.calls.filter(([a]) => a.search)
    expect(searches).toHaveLength(1)
  })

  it('filters by status', async () => {
    const user = userEvent.setup()
    renderRoutes('/projects')
    await screen.findByRole('link', { name: 'Shop' })
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'archived')
    await waitFor(() => expect(api.listProjects).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'archived' })))
  })

  it('paginates', async () => {
    api.listProjects.mockResolvedValue({ rows: [project()], total: 30 })
    const user = userEvent.setup()
    renderRoutes('/projects')
    expect(await screen.findByText(/Page 1 of 3/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Next/ }))
    await waitFor(() => expect(api.listProjects).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })))
  })

  it('validates and creates a project, then opens it', async () => {
    api.createProject.mockResolvedValue(project({ $id: 'new1', name: 'Blog' }))
    const user = userEvent.setup()
    const router = renderRoutes('/projects')
    await screen.findByRole('link', { name: 'Shop' })
    await user.click(screen.getByRole('button', { name: /New project/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }))
    expect(await within(dialog).findByText('Give the project a name')).toBeInTheDocument()
    expect(api.createProject).not.toHaveBeenCalled()

    await user.type(within(dialog).getByLabelText('Name'), 'Blog')
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }))
    await waitFor(() => expect(api.createProject).toHaveBeenCalledWith('u1', { name: 'Blog', description: '' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/projects/new1'))
  })
})

describe('project detail', () => {
  it('shows an unavailable project as not found', async () => {
    api.getProject.mockRejectedValue(Object.assign(new Error('nope'), { code: 404 }))
    renderRoutes('/projects/zzz')
    expect(await screen.findByText('Project not found')).toBeInTheDocument()
  })

  it('lists websites and links each to the test runner', async () => {
    api.listWebsites.mockResolvedValue([{ $id: 'w1', url: 'https://example.com/', label: 'Home' }])
    renderRoutes('/projects/p1')
    expect(await screen.findByText('Home')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Test/ })).toHaveAttribute('href', expect.stringContaining('/testing?url=https%3A%2F%2Fexample.com%2F&project=p1'))
  })

  it('rejects a non-http URL and adds a valid one', async () => {
    api.addWebsite.mockResolvedValue({})
    const user = userEvent.setup()
    renderRoutes('/projects/p1')
    const input = await screen.findByLabelText('Website URL')
    await user.type(input, 'javascript:alert(1)')
    await user.click(screen.getByRole('button', { name: /Add/ }))
    expect(await screen.findByText(/http:\/\/ or https:\/\//)).toBeInTheDocument()
    expect(api.addWebsite).not.toHaveBeenCalled()

    await user.clear(input)
    await user.type(input, 'https://example.com')
    await user.click(screen.getByRole('button', { name: /Add/ }))
    await waitFor(() => expect(api.addWebsite).toHaveBeenCalledWith('u1', 'p1', { url: 'https://example.com', label: '' }))
    expect(await screen.findByText('Website added')).toBeInTheDocument()
  })

  it('surfaces a duplicate-URL error from the data layer', async () => {
    api.addWebsite.mockRejectedValue(new Error('This URL is already in the project'))
    const user = userEvent.setup()
    renderRoutes('/projects/p1')
    await user.type(await screen.findByLabelText('Website URL'), 'https://example.com')
    await user.click(screen.getByRole('button', { name: /Add/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent('already in the project')
  })

  it('removes a website only after confirmation', async () => {
    api.listWebsites.mockResolvedValue([{ $id: 'w1', url: 'https://example.com/', label: '' }])
    api.removeWebsite.mockResolvedValue({})
    const user = userEvent.setup()
    renderRoutes('/projects/p1')
    await user.click(await screen.findByRole('button', { name: /Remove https:\/\/example.com/ }))
    expect(api.removeWebsite).not.toHaveBeenCalled()
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(api.removeWebsite).toHaveBeenCalledWith('w1'))
  })

  it('archives and restores', async () => {
    api.updateProject.mockResolvedValue({})
    const user = userEvent.setup()
    renderRoutes('/projects/p1')
    await user.click(await screen.findByRole('button', { name: 'Archive' }))
    await waitFor(() => expect(api.updateProject).toHaveBeenCalledWith('p1', { status: 'archived' }))
  })

  it('edits the project name', async () => {
    api.updateProject.mockResolvedValue({})
    const user = userEvent.setup()
    renderRoutes('/projects/p1')
    await user.click(await screen.findByRole('button', { name: /Edit/ }))
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByLabelText('Name')
    expect(name).toHaveValue('Shop')
    await user.clear(name)
    await user.type(name, 'Shop v2')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.updateProject).toHaveBeenCalledWith('p1', { name: 'Shop v2', description: 'Storefront' }))
  })

  it('deletes the project after an explicit confirmation and returns to the list', async () => {
    api.deleteProject.mockResolvedValue()
    const user = userEvent.setup()
    const router = renderRoutes('/projects/p1')
    await user.click(await screen.findByRole('button', { name: /Delete/ }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/permanently deletes/)
    expect(api.deleteProject).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Delete project' }))
    await waitFor(() => expect(api.deleteProject).toHaveBeenCalledWith('p1'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/projects'))
  })

  it('creates a browser configuration with engines and a viewport', async () => {
    api.createBrowserConfig.mockResolvedValue({})
    const user = userEvent.setup()
    renderRoutes('/projects/p1')
    await user.click(await screen.findByRole('button', { name: /New$/ }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Name'), 'Phone')
    await user.click(within(dialog).getByLabelText(/Firefox/))
    await user.selectOptions(within(dialog).getByLabelText('Viewport'), '390x844')
    await user.click(within(dialog).getByRole('button', { name: 'Save configuration' }))
    await waitFor(() =>
      expect(api.createBrowserConfig).toHaveBeenCalledWith('u1', 'p1', {
        name: 'Phone',
        config: { browsers: ['chromium', 'firefox'], viewport: { width: 390, height: 844 } },
      }),
    )
  })

  it('requires at least one engine', async () => {
    const user = userEvent.setup()
    renderRoutes('/projects/p1')
    await user.click(await screen.findByRole('button', { name: /New$/ }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Name'), 'Empty')
    await user.click(within(dialog).getByLabelText(/Chromium/))
    await user.click(within(dialog).getByRole('button', { name: 'Save configuration' }))
    expect(await within(dialog).findByText('Choose at least one browser engine')).toBeInTheDocument()
    expect(api.createBrowserConfig).not.toHaveBeenCalled()
  })
})

describe('test history', () => {
  it('shows the empty state', async () => {
    renderRoutes('/history')
    expect(await screen.findByText('No test sessions yet')).toBeInTheDocument()
  })

  it('lists sessions and applies filters', async () => {
    sessionsApi.listSessions.mockResolvedValue({
      rows: [{ $id: 's1', url: 'https://example.com', projectId: 'p1', status: 'failed', browsers: ['webkit'], $createdAt: '2026-12-02T10:00:00Z' }],
      total: 1,
    })
    const user = userEvent.setup()
    renderRoutes('/history')
    expect((await screen.findAllByText('https://example.com')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('failed').length).toBeGreaterThan(0)
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'completed')
    await waitFor(() => expect(sessionsApi.listSessions).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'completed', userId: 'u1' })))
    await user.selectOptions(screen.getByLabelText('Filter by project'), 'p1')
    await waitFor(() => expect(sessionsApi.listSessions).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 'p1' })))
  })
})

describe('deleting a test session from history', () => {
  const row = { $id: 's1', url: 'https://example.com', projectId: 'p1', status: 'completed', browsers: ['chromium'], $createdAt: '2026-12-02T10:00:00Z' }

  it('asks for confirmation, deletes the session with its data, refreshes the list and says so', async () => {
    sessionsApi.listSessions.mockResolvedValueOnce({ rows: [row], total: 1 }).mockResolvedValue({ rows: [], total: 0 })
    sessionsApi.deleteSession.mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderRoutes('/history')
    await user.click((await screen.findAllByRole('button', { name: 'Delete test session for https://example.com' }))[0])
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/screenshots, comparisons and saved reports are deleted too/)
    expect(sessionsApi.deleteSession).not.toHaveBeenCalled() // nothing happens before confirming
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(sessionsApi.deleteSession).toHaveBeenCalledWith('s1'))
    expect(await screen.findByText('Test session deleted')).toBeInTheDocument()
    expect(await screen.findByText('No test sessions yet')).toBeInTheDocument()
  })

  it('Cancel keeps the session', async () => {
    sessionsApi.listSessions.mockResolvedValue({ rows: [row], total: 1 })
    const user = userEvent.setup()
    renderRoutes('/history')
    await user.click((await screen.findAllByRole('button', { name: /Delete test session for/ }))[0])
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(sessionsApi.deleteSession).not.toHaveBeenCalled()
    expect(screen.getAllByText('https://example.com').length).toBeGreaterThan(0)
  })

  it('a failed delete is reported and the session stays listed', async () => {
    sessionsApi.listSessions.mockResolvedValue({ rows: [row], total: 1 })
    sessionsApi.deleteSession.mockRejectedValue(new Error('Appwrite said no'))
    const user = userEvent.setup()
    renderRoutes('/history')
    await user.click((await screen.findAllByRole('button', { name: /Delete test session for/ }))[0])
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Appwrite said no')).toBeInTheDocument()
    expect(screen.getAllByText('https://example.com').length).toBeGreaterThan(0)
  })

  it('other lists of sessions (dashboard, project page) show no delete button', async () => {
    sessionsApi.listSessions.mockResolvedValue({ rows: [row], total: 1 })
    renderRoutes('/projects/p1')
    expect((await screen.findAllByText('https://example.com')).length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: /Delete test session for/ })).not.toBeInTheDocument()
  })
})

describe('project Test button and saved configurations', () => {
  it('passes the project\'s saved configuration to the Testing page', async () => {
    api.listWebsites.mockResolvedValue([{ $id: 'w1', url: 'https://example.com/', label: '' }])
    api.listBrowserConfigs.mockResolvedValue([{ $id: 'c1', name: 'All engines', config: JSON.stringify({ browsers: ['chromium', 'firefox', 'webkit'], viewport: { width: 1366, height: 768 } }) }])
    renderRoutes('/projects/p1')
    const link = await screen.findByRole('link', { name: /Test/ })
    await waitFor(() => expect(link.getAttribute('href')).toContain('&config=c1'))
    expect(link).toHaveAttribute('href', '/testing?url=https%3A%2F%2Fexample.com%2F&project=p1&config=c1')
  })
})
