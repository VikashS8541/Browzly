import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import InspectorPage from '../features/inspector/InspectorPage'
import PlaygroundPage from '../features/inspector/PlaygroundPage'
import { PreviewPane } from '../features/inspector/PreviewPane'
import { DomTree } from '../features/inspector/DomTree'
import { groupComputed } from '../features/inspector/styleGroups'
import { Toaster } from '../components/feedback/Toaster'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import { useInspectorStore } from '../stores/inspectorStore'
import * as api from '../features/inspector/inspectorApi'
import * as snippets from '../features/inspector/snippetsApi'
import * as testingApi from '../features/testing/testingApi'

vi.mock('../features/inspector/inspectorApi')
vi.mock('../features/inspector/snippetsApi', async (orig) => ({
  ...(await orig()),
  listSnippets: vi.fn(),
  createSnippet: vi.fn(),
  updateSnippet: vi.fn(),
  deleteSnippet: vi.fn(),
}))
vi.mock('../features/testing/testingApi', () => ({ fetchEngines: vi.fn() }))

const snap = (extra = {}) => ({
  mime: 'image/png', base64: 'AAAA', bytes: 4, viewport: { width: 1366, height: 768 },
  captured: { width: 1000, height: 2000 }, document: { width: 1000, height: 2000 }, truncated: false, ...extra,
})
const session = {
  id: 'a'.repeat(32), engine: 'chromium', label: 'Chromium (Playwright build)', browserVersion: '159', url: 'https://example.com/',
  title: 'Example', status: 200, viewport: { width: 1366, height: 768 }, expiresAt: new Date(Date.now() + 300000).toISOString(), cssRules: null, blockedRequests: [],
}
const element = (over = {}) => ({
  path: [1, 0], tag: 'h1', id: null, classes: ['title'], selector: 'html > body > h1.title', attributes: [['class', 'title']], text: 'Hello',
  html: '<h1 class="title">Hello</h1>', rect: { x: 100, y: 200, width: 300, height: 50 },
  box: { margin: [1, 2, 3, 4], border: [0, 0, 0, 0], padding: [5, 6, 7, 8] },
  computed: { display: 'block', color: 'rgb(0, 0, 0)', 'font-size': '32px', 'margin-top': '1px', 'row-gap': 'normal', cursor: 'auto' }, ...over,
})
const tree = {
  nodes: 5, truncated: false,
  root: { k: 0, t: 'html', ch: [{ k: 0, t: 'head' }, { k: 1, t: 'body', ch: [{ k: 0, t: 'h1', c: 'title', x: 'Hello' }, { k: 1, t: 'div', i: 'box', ch: [{ k: 0, t: 'p', x: 'deep' }] }] }] },
}

function renderPage(Page, path = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}><Page /><Toaster /></MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useToastStore.setState({ toasts: [] })
  useInspectorStore.getState().clear()
  useAuthStore.setState({ user: { $id: 'u1' }, status: 'authenticated' })
  testingApi.fetchEngines.mockResolvedValue({ engines: [{ id: 'chromium', label: 'Chromium (Playwright build)', available: true, version: '159' }, { id: 'webkit', label: 'WebKit', available: false }] })
  api.openSession.mockResolvedValue({ session, snapshot: snap() })
  api.getDom.mockResolvedValue({ dom: tree })
  api.getElement.mockResolvedValue({ element: element() })
  api.pickAt.mockResolvedValue({ element: element() })
  api.getSession.mockResolvedValue({ session })
  snippets.listSnippets.mockResolvedValue([])
})

describe('styleGroups', () => {
  it('groups, filters and hides empty groups', () => {
    const groups = groupComputed(element().computed)
    expect(groups.map((g) => g.name)).toEqual(['Layout', 'Flex and grid', 'Spacing', 'Typography', 'Other'])
    expect(groups.find((g) => g.name === 'Layout').rows).toEqual([['display', 'block']])
    expect(groupComputed(element().computed, 'rgb').map((g) => g.name)).toEqual(['Typography'])
    expect(groupComputed(null)).toEqual([])
  })
})

describe('PreviewPane', () => {
  it('maps a click to page coordinates and outlines the selection proportionally', () => {
    const onPick = vi.fn()
    render(<PreviewPane snapshot={snap()} selected={element()} onPick={onPick} />)
    const img = screen.getByAltText('Page preview')
    img.getBoundingClientRect = () => ({ left: 10, top: 20, width: 500, height: 1000 }) // displayed at half size
    fireEvent.click(img, { clientX: 260, clientY: 520 })
    expect(onPick).toHaveBeenCalledWith({ x: 500, y: 1000 })
    const o = screen.getByTestId('selection-outline')
    expect(o.style.left).toBe('10%')
    expect(o.style.top).toBe('10%')
    expect(o.style.width).toBe('30%')
  })
  it('does not pick when picking is off and warns about truncated pages', () => {
    const onPick = vi.fn()
    render(<PreviewPane snapshot={snap({ truncated: true })} onPick={onPick} picking={false} />)
    fireEvent.click(screen.getByAltText('Page preview'))
    expect(onPick).not.toHaveBeenCalled()
    expect(screen.getByText(/taller than 12,000/)).toBeInTheDocument()
  })
})

describe('DomTree', () => {
  it('expands, selects by path and reveals the selected element', async () => {
    const onSelect = vi.fn()
    const { rerender } = render(<DomTree dom={tree} selectedPath={null} onSelect={onSelect} />)
    expect(screen.getByRole('tree', { name: 'DOM tree' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /<h1/ }))
    expect(onSelect).toHaveBeenCalledWith([1, 0])
    expect(screen.queryByText('deep')).not.toBeInTheDocument() // div#box is collapsed
    rerender(<DomTree dom={tree} selectedPath={[1, 1, 0]} onSelect={onSelect} />)
    expect(await screen.findByText('deep')).toBeInTheDocument() // revealed
    await userEvent.click(screen.getByRole('button', { name: 'Collapse div' }))
    expect(screen.queryByText('deep')).not.toBeInTheDocument()
  })
})

describe('InspectorPage', () => {
  it('opens a session, picks an element from the preview and shows computed styles and the box model', async () => {
    renderPage(InspectorPage)
    await userEvent.type(screen.getByLabelText('Website URL'), 'https://example.com')
    await userEvent.click(screen.getByRole('button', { name: /Open page/ }))
    expect(await screen.findByAltText(/Live preview of/)).toBeInTheDocument()
    expect(api.openSession).toHaveBeenCalledWith({ url: 'https://example.com/', engine: 'chromium', viewport: { width: 1366, height: 768 } })
    const img = screen.getByAltText(/Live preview of/)
    img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 2000 })
    fireEvent.click(img, { clientX: 150, clientY: 210 })
    expect(await screen.findByTestId('selector')).toHaveTextContent('html > body > h1.title')
    expect(api.pickAt).toHaveBeenCalledWith(session.id, { x: 150, y: 210 })
    expect(screen.getByLabelText('Box model')).toHaveTextContent('300 × 50')
    expect(screen.getByText('font-size')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Filter computed styles'), 'color')
    expect(screen.queryByText('font-size')).not.toBeInTheDocument()
  })

  it('loads the DOM tree on demand and selecting a node fetches that element', async () => {
    renderPage(InspectorPage)
    await userEvent.type(screen.getByLabelText('Website URL'), 'https://example.com')
    await userEvent.click(screen.getByRole('button', { name: /Open page/ }))
    await screen.findByAltText(/Live preview of/)
    expect(api.getDom).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('tab', { name: 'Elements' }))
    await userEvent.click(await screen.findByRole('button', { name: /<h1/ }))
    await waitFor(() => expect(api.getElement).toHaveBeenCalledWith(session.id, [1, 0]))
  })

  it('resizes the viewport and refreshes the selected element', async () => {
    api.setViewport.mockResolvedValue({ session: { ...session, viewport: { width: 390, height: 844 } }, snapshot: snap({ viewport: { width: 390, height: 844 }, captured: { width: 390, height: 900 } }) })
    useInspectorStore.getState().setOpened({ session, snapshot: snap() })
    useInspectorStore.getState().setSelected(element())
    renderPage(InspectorPage)
    await userEvent.selectOptions(screen.getByLabelText('Viewport'), '390x844')
    await waitFor(() => expect(api.setViewport).toHaveBeenCalledWith(session.id, { width: 390, height: 844 }))
    await waitFor(() => expect(api.getElement).toHaveBeenCalledWith(session.id, [1, 0]))
    await userEvent.click(screen.getByRole('button', { name: 'Rotate viewport' }))
    await waitFor(() => expect(api.setViewport).toHaveBeenLastCalledWith(session.id, { width: 844, height: 390 }))
  })

  it('returns to the open form with an explanation when the server session is gone', async () => {
    api.pickAt.mockRejectedValue(Object.assign(new Error('gone'), { status: 404 }))
    useInspectorStore.getState().setOpened({ session, snapshot: snap() })
    renderPage(InspectorPage)
    const img = screen.getByAltText(/Live preview of/)
    img.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 2000 })
    fireEvent.click(img, { clientX: 5, clientY: 5 })
    expect(await screen.findByText(/session ended/)).toBeInTheDocument()
    expect(screen.getByLabelText('Website URL')).toBeInTheDocument()
  })

  it('shows server refusals (e.g. blocked URL) as an error toast', async () => {
    api.openSession.mockRejectedValue(Object.assign(new Error('Private, loopback and reserved IP addresses cannot be tested'), { status: 422 }))
    renderPage(InspectorPage)
    await userEvent.type(screen.getByLabelText('Website URL'), 'http://10.0.0.1')
    await userEvent.click(screen.getByRole('button', { name: /Open page/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot be tested/)
  })

  it('ending the session closes it on the server and resets the page', async () => {
    api.closeSession.mockResolvedValue(null)
    useInspectorStore.getState().setOpened({ session, snapshot: snap() })
    renderPage(InspectorPage)
    await userEvent.click(screen.getByRole('button', { name: /End session/ }))
    expect(api.closeSession).toHaveBeenCalledWith(session.id)
    expect(await screen.findByLabelText('Website URL')).toBeInTheDocument()
  })
})

describe('PlaygroundPage', () => {
  const open = () => useInspectorStore.getState().setOpened({ session, snapshot: snap({ base64: 'BEFORE' }) })

  it('applies CSS, shows the rule count and the after screenshot, and compares with before', async () => {
    open()
    api.applyCss.mockResolvedValue({ rules: 2, session: { ...session, cssRules: 2 }, snapshot: snap({ base64: 'AFTER' }) })
    renderPage(PlaygroundPage)
    await userEvent.type(screen.getByLabelText('CSS'), 'h1 {{ color: red }')
    await userEvent.click(screen.getByRole('button', { name: /Apply/ }))
    expect(await screen.findByText('2 rules applied')).toBeInTheDocument()
    expect(api.applyCss).toHaveBeenCalledWith(session.id, 'h1 { color: red }')
    expect(screen.getByAltText(/Styled preview/).src).toContain('AFTER')
    await userEvent.click(screen.getByRole('button', { name: 'Before' }))
    expect(screen.getByAltText(/Original preview/).src).toContain('BEFORE')
  })

  it('Ctrl+Enter applies and Reset clears the CSS and makes the clean page the new baseline', async () => {
    open()
    api.applyCss.mockResolvedValueOnce({ rules: 1, session, snapshot: snap({ base64: 'AFTER' }) }).mockResolvedValueOnce({ rules: 0, session, snapshot: snap({ base64: 'CLEAN' }) })
    renderPage(PlaygroundPage)
    await userEvent.type(screen.getByLabelText('CSS'), 'p {{ margin: 0 }{Control>}{Enter}{/Control}')
    await waitFor(() => expect(api.applyCss).toHaveBeenCalledWith(session.id, 'p { margin: 0 }'))
    await userEvent.click(screen.getByRole('button', { name: /Reset/ }))
    await waitFor(() => expect(api.applyCss).toHaveBeenLastCalledWith(session.id, ''))
    expect(screen.getByLabelText('CSS')).toHaveValue('')
    await waitFor(() => expect(useInspectorStore.getState().baseline.base64).toBe('CLEAN'))
  })

  it('disables the before view after the viewport changed', async () => {
    useInspectorStore.getState().setOpened({ session, snapshot: snap() })
    useInspectorStore.getState().setSnapshot(snap({ viewport: { width: 390, height: 844 } }))
    renderPage(PlaygroundPage)
    expect(screen.getByRole('button', { name: 'Before' })).toBeDisabled()
  })

  it('inserts a rule for the selected element', async () => {
    open()
    useInspectorStore.getState().setSelected(element())
    renderPage(PlaygroundPage)
    await userEvent.click(screen.getByRole('button', { name: /Rule for selected/ }))
    expect(screen.getByLabelText('CSS')).toHaveValue('html > body > h1.title {\n  \n}\n')
  })

  it('saves, lists, loads and deletes experiments', async () => {
    open()
    snippets.createSnippet.mockResolvedValue({ $id: 's1', name: 'Big', css: 'h1{}' })
    renderPage(PlaygroundPage)
    await userEvent.type(screen.getByLabelText('CSS'), 'h1{{}')
    await userEvent.click(screen.getByRole('button', { name: /^Save/ }))
    expect(await screen.findByText('Give the experiment a name')).toBeInTheDocument()
    expect(snippets.createSnippet).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('Name'), 'Big')
    snippets.listSnippets.mockResolvedValue([{ $id: 's1', name: 'Big', css: 'h1{}', $updatedAt: '2026-12-02T10:00:00.000Z' }])
    await userEvent.click(screen.getByRole('button', { name: /^Save/ }))
    await waitFor(() => expect(snippets.createSnippet).toHaveBeenCalledWith({ userId: 'u1', name: 'Big', css: 'h1{}' }))
    expect(await screen.findByText('Big')).toBeInTheDocument()

    await userEvent.clear(screen.getByLabelText('CSS'))
    await userEvent.click(screen.getByRole('button', { name: 'Load' }))
    expect(screen.getByLabelText('CSS')).toHaveValue('h1{}')

    snippets.deleteSnippet.mockResolvedValue(null)
    await userEvent.click(screen.getByRole('button', { name: 'Delete Big' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(snippets.deleteSnippet).toHaveBeenCalledWith('s1'))
  })
})
