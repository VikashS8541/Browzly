const crypto = require('node:crypto')
const { EventEmitter } = require('node:events')

class JobError extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

const FORCE_FINISH_MS = 10000 // a cancelled job that does not stop by itself is released after this long

/**
 * In-process job queue. Jobs wait in FIFO order, at most `maxRunning` execute at once, and each user may have one
 * queued-or-running job. Progress is pushed through `events` ('update'); results are kept briefly in memory
 * and fetched over REST, so socket messages stay small.
 */
function createJobManager({ maxRunning = 2, maxQueued = 10, resultTtlMs = 10 * 60 * 1000, keepResults = 2, keepJobs = 20, maxJobs = 500 } = {}) {
  const events = new EventEmitter()
  const jobs = new Map()
  const queue = []
  const activeByUser = new Map()
  const timers = new Set()
  let running = 0

  const view = (j) => ({
    id: j.id,
    type: j.type,
    runner: j.runner,
    url: j.url,
    status: j.status,
    createdAt: j.createdAt,
    startedAt: j.startedAt,
    finishedAt: j.finishedAt,
    progress: j.progress,
    position: j.status === 'queued' ? queue.indexOf(j.id) + 1 : null,
    error: j.error,
    hasResult: j.result != null,
  })
  const emit = (j) => events.emit('update', { userId: j.userId, job: view(j) })

  function trim(userId) {
    const mine = [...jobs.values()].filter((j) => j.userId === userId && j.finishedAt) // insertion order = oldest first
    for (const j of mine.slice(0, Math.max(0, mine.length - keepJobs))) jobs.delete(j.id)
    for (const j of mine.slice(0, Math.max(0, mine.length - keepResults))) j.result = null
    if (jobs.size > maxJobs) {
      for (const j of jobs.values()) {
        if (jobs.size <= maxJobs) break
        if (j.finishedAt) jobs.delete(j.id)
      }
    }
  }

  function finish(job, status, { result = null, error = null } = {}) {
    if (job.finishedAt) return
    const wasRunning = job.status === 'running'
    job.status = status
    job.finishedAt = new Date().toISOString()
    job.result = status === 'completed' ? result : null
    job.error = error
    if (status === 'completed') job.progress = { ...job.progress, done: job.progress.total, message: 'Finished' }
    if (wasRunning) running -= 1
    activeByUser.delete(job.userId)
    if (job.result != null) {
      const t = setTimeout(() => {
        timers.delete(t)
        job.result = null
      }, resultTtlMs)
      t.unref()
      timers.add(t)
    }
    trim(job.userId)
    emit(job)
    pump()
  }

  function start(job) {
    running += 1
    job.status = 'running'
    job.startedAt = new Date().toISOString()
    emit(job)
    const progress = ({ done, total, message }) => {
      if (job.finishedAt) return
      job.progress = {
        done: Math.max(0, Math.min(Number(done) || 0, job.progress.total)),
        total: Number(total) > 0 ? Math.min(Number(total), 1000) : job.progress.total,
        message: String(message ?? '').slice(0, 120),
      }
      emit(job)
    }
    Promise.resolve()
      .then(() => job.execute({ signal: job.ac.signal, progress }))
      .then(
        (result) => finish(job, job.cancelRequested ? 'cancelled' : 'completed', { result }),
        (err) => {
          if (job.cancelRequested) return finish(job, 'cancelled')
          const safe = err && err.status && err.status < 500
          finish(job, 'failed', { error: { code: err?.code || 'failed', message: safe ? err.message : 'The test failed unexpectedly' } })
        },
      )
  }

  function pump() {
    while (running < maxRunning && queue.length) {
      const job = jobs.get(queue.shift())
      if (job && job.status === 'queued') start(job)
    }
    for (const id of queue) {
      const j = jobs.get(id)
      if (j) emit(j) // queue positions changed
    }
  }

  function submit({ userId, type, runner = 'local', url, total, execute }) {
    if (activeByUser.has(userId)) throw new JobError(429, 'You already have a test in progress. Wait for it to finish or cancel it.', 'job_active')
    if (running >= maxRunning && queue.length >= maxQueued) throw new JobError(503, 'The test queue is full. Try again in a moment.', 'queue_full')
    const job = {
      id: crypto.randomUUID(), userId, type, runner, url, status: 'queued', createdAt: new Date().toISOString(),
      startedAt: null, finishedAt: null, progress: { done: 0, total: Math.max(1, total || 1), message: 'Waiting for a free browser' },
      error: null, result: null, execute, ac: new AbortController(), cancelRequested: false,
    }
    jobs.set(job.id, job)
    activeByUser.set(userId, job.id)
    queue.push(job.id)
    emit(job)
    pump()
    return view(job)
  }

  const own = (userId, id) => {
    const j = jobs.get(id)
    return j && j.userId === userId ? j : null
  }

  function cancel(userId, id) {
    const job = own(userId, id)
    if (!job) return null
    if (job.finishedAt || job.cancelRequested) return view(job)
    if (job.status === 'queued') {
      const i = queue.indexOf(job.id)
      if (i >= 0) queue.splice(i, 1)
      finish(job, 'cancelled')
      return view(job)
    }
    job.cancelRequested = true
    job.progress = { ...job.progress, message: 'Cancelling' }
    job.ac.abort()
    emit(job)
    const t = setTimeout(() => {
      timers.delete(t)
      finish(job, 'cancelled')
    }, FORCE_FINISH_MS)
    t.unref()
    timers.add(t)
    return view(job)
  }

  return {
    events,
    submit,
    cancel,
    get: (userId, id) => {
      const j = own(userId, id)
      return j ? view(j) : null
    },
    list: (userId) => [...jobs.values()].filter((j) => j.userId === userId).reverse().map(view),
    result: (userId, id) => {
      const j = own(userId, id)
      return j ? { status: j.status, result: j.result } : null
    },
    stats: () => ({ running, queued: queue.length, maxRunning, maxQueued }),
    shutdown() {
      for (const j of jobs.values()) if (!j.finishedAt) j.ac.abort()
      for (const t of timers) clearTimeout(t)
      timers.clear()
    },
  }
}

module.exports = { createJobManager, JobError }
