import { apiFetch, ApiError } from './api'
import { getSocket } from './socket'
import { useJobStore } from '../stores/jobStore'

const POLL_MS = 2500
const FINISHED = ['completed', 'failed', 'cancelled']
const abortError = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })

/**
 * Queue a test on the server and wait for it. Progress arrives over Socket.IO; if the socket is down the job is polled
 * instead, so the UI never hangs on a dropped connection. Aborting `signal` cancels the job on the server.
 * Resolves with the same result object the synchronous endpoints return.
 */
export async function runJob(type, params, { signal } = {}) {
  const { job: created } = await apiFetch('/api/jobs', { method: 'POST', body: JSON.stringify({ type, params }), signal })
  const store = useJobStore.getState()
  store.setJob(created)
  const socket = getSocket()

  return new Promise((resolve, reject) => {
    let done = false
    let poll
    const cleanup = () => {
      done = true
      clearInterval(poll)
      socket.off('job:update', onUpdate)
      socket.off('connect', refresh)
      signal?.removeEventListener('abort', onAbort)
      if (useJobStore.getState().job?.id === created.id) useJobStore.getState().clear()
    }
    const settle = async (job) => {
      cleanup()
      try {
        if (job.status === 'cancelled') return reject(abortError())
        if (job.status === 'failed') return reject(new ApiError(job.error?.message || 'The test failed', 500))
        resolve(await apiFetch(`/api/jobs/${created.id}/result`))
      } catch (err) {
        reject(err)
      }
    }
    function onUpdate(job) {
      if (done || job.id !== created.id) return
      useJobStore.getState().setJob(job)
      if (FINISHED.includes(job.status)) settle(job)
    }
    function refresh() {
      if (done) return
      apiFetch(`/api/jobs/${created.id}`).then((r) => onUpdate(r.job)).catch(() => {})
    }
    function onAbort() {
      if (done) return
      apiFetch(`/api/jobs/${created.id}/cancel`, { method: 'POST' }).catch(() => {})
      cleanup()
      reject(abortError())
    }
    socket.on('job:update', onUpdate)
    socket.on('connect', refresh)
    signal?.addEventListener('abort', onAbort)
    poll = setInterval(() => { if (!socket.connected) refresh() }, POLL_MS)
    refresh() // covers anything that happened between creating the job and listening
  })
}
