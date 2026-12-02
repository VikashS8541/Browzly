import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { EventEmitter } from 'node:events'
import { JobProgress } from '../components/JobProgress'
import { useJobStore } from '../stores/jobStore'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))
const sock = vi.hoisted(() => ({ current: null }))
vi.mock('../lib/api', () => ({ apiFetch: api.apiFetch, ApiError: class ApiError extends Error { constructor(m, s) { super(m); this.status = s } }, API_URL: 'http://x', getAuthToken: async () => 't' }))
vi.mock('../lib/socket', () => ({ getSocket: () => sock.current, closeSocket: () => {} }))

import { runJob } from '../lib/jobs'

const job = (over = {}) => ({ id: 'j1', type: 'audit', url: 'https://a.test/', status: 'running', progress: { done: 1, total: 3, message: 'Auditing in Firefox' }, position: null, error: null, ...over })

function fakeSocket(connected = true) {
  const s = new EventEmitter()
  s.connected = connected
  s.off = s.removeListener.bind(s)
  return s
}

beforeEach(() => {
  api.apiFetch.mockReset()
  useJobStore.getState().clear()
  sock.current = fakeSocket()
})
afterEach(() => vi.useRealTimers())

describe('JobProgress', () => {
  it('renders nothing without a job', () => {
    const { container } = render(<JobProgress />)
    expect(container).toBeEmptyDOMElement()
  })
  it('shows the queue position while waiting', () => {
    useJobStore.getState().setJob(job({ status: 'queued', position: 2, progress: { done: 0, total: 3, message: 'Waiting' } }))
    render(<JobProgress />)
    expect(screen.getByTestId('job-message')).toHaveTextContent('Queued · position 2')
    expect(screen.queryByTestId('job-count')).not.toBeInTheDocument()
  })
  it('shows the server message and the count while running, and updates live', () => {
    useJobStore.getState().setJob(job())
    render(<JobProgress />)
    expect(screen.getByTestId('job-message')).toHaveTextContent('Auditing in Firefox')
    expect(screen.getByTestId('job-count')).toHaveTextContent('1 of 3 done')
    act(() => useJobStore.getState().setJob(job({ progress: { done: 2, total: 3, message: 'Firefox finished' } })))
    expect(screen.getByTestId('job-count')).toHaveTextContent('2 of 3 done')
  })
})

describe('runJob', () => {
  const routes = (map) => api.apiFetch.mockImplementation(async (path, opts = {}) => {
    const key = `${opts.method || 'GET'} ${path}`
    if (!(key in map)) throw new Error('unexpected ' + key)
    const v = map[key]
    return typeof v === 'function' ? v(opts) : v
  })

  it('queues the job, follows socket updates into the store, and resolves with the result', async () => {
    routes({ 'POST /api/jobs': { job: job({ status: 'queued' }) }, 'GET /api/jobs/j1': { job: job({ status: 'queued' }) }, 'GET /api/jobs/j1/result': { url: 'https://a.test/', results: [] } })
    const p = runJob('audit', { url: 'https://a.test/' })
    await vi.waitFor(() => expect(sock.current.listenerCount('job:update')).toBe(1))
    expect(JSON.parse(api.apiFetch.mock.calls[0][1].body)).toEqual({ type: 'audit', params: { url: 'https://a.test/' } })
    sock.current.emit('job:update', job({ id: 'other', progress: { done: 3, total: 3, message: 'not mine' } }))
    sock.current.emit('job:update', job())
    expect(useJobStore.getState().job.progress.message).toBe('Auditing in Firefox')
    sock.current.emit('job:update', job({ status: 'completed', progress: { done: 3, total: 3, message: 'Finished' } }))
    await expect(p).resolves.toEqual({ url: 'https://a.test/', results: [] })
    expect(useJobStore.getState().job).toBeNull()
    expect(sock.current.listenerCount('job:update')).toBe(0)
  })

  it('rejects with the server message when the job fails', async () => {
    routes({ 'POST /api/jobs': { job: job() }, 'GET /api/jobs/j1': { job: job() } })
    const p = runJob('run', {})
    await vi.waitFor(() => expect(sock.current.listenerCount('job:update')).toBe(1))
    sock.current.emit('job:update', job({ status: 'failed', error: { code: 'busy', message: 'The test runner is busy.' } }))
    await expect(p).rejects.toThrow('The test runner is busy.')
  })

  it('treats a server-side cancellation as an abort', async () => {
    routes({ 'POST /api/jobs': { job: job() }, 'GET /api/jobs/j1': { job: job() } })
    const p = runJob('run', {})
    await vi.waitFor(() => expect(sock.current.listenerCount('job:update')).toBe(1))
    sock.current.emit('job:update', job({ status: 'cancelled' }))
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('aborting the signal cancels the job on the server and rejects at once', async () => {
    routes({ 'POST /api/jobs': { job: job() }, 'GET /api/jobs/j1': { job: job() }, 'POST /api/jobs/j1/cancel': { job: job({ status: 'running' }) } })
    const ctrl = new AbortController()
    const p = runJob('run', {}, { signal: ctrl.signal })
    await vi.waitFor(() => expect(sock.current.listenerCount('job:update')).toBe(1))
    ctrl.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    expect(api.apiFetch.mock.calls.some(([path, o]) => path === '/api/jobs/j1/cancel' && o.method === 'POST')).toBe(true)
    expect(useJobStore.getState().job).toBeNull()
  })

  it('polls while the socket is down, so a dropped connection never hangs the page', async () => {
    vi.useFakeTimers()
    sock.current = fakeSocket(false)
    let polled = 0
    routes({
      'POST /api/jobs': { job: job() },
      'GET /api/jobs/j1': () => ({ job: ++polled < 3 ? job() : job({ status: 'completed' }) }),
      'GET /api/jobs/j1/result': { ok: 1 },
    })
    const p = runJob('run', {})
    await vi.advanceTimersByTimeAsync(10000)
    await expect(p).resolves.toEqual({ ok: 1 })
  })

  it('surfaces a refused job (for example one already running) without touching the socket', async () => {
    api.apiFetch.mockRejectedValue(Object.assign(new Error('You already have a test in progress.'), { status: 429 }))
    await expect(runJob('run', {})).rejects.toThrow('already have a test')
    expect(sock.current.listenerCount('job:update')).toBe(0)
  })
})
