const { runSession } = require('../browser/runner')
const { runResponsive } = require('../browser/responsive')
const { runAudit } = require('../browser/audit')
const { probeEngines } = require('../browser/engines')

const JOB_TYPES = ['run', 'responsive', 'audit']

/**
 * A runner adapter executes the three kinds of test job somewhere. The interface:
 *   { id, label, kind: 'local' | 'remote', description,
 *     available(): Promise<{ ok, detail?, engines? }>,
 *     run(opts), responsive(opts), audit(opts) }      // opts are the options the Playwright runners already take
 * Adapters receive an AbortSignal and an onProgress callback and must honour both. They must also keep the SSRF guarantee:
 * every URL, redirect and subresource is validated before the target is contacted (use createGuardedContext, or enforce it remotely).
 * `overrides` lets tests swap the runner functions without launching browsers.
 */
function createLocalAdapter(overrides = {}) {
  return {
    id: 'local',
    label: 'Local Playwright browsers',
    kind: 'local',
    description: 'Chromium, Firefox and WebKit (Playwright builds) running on the Browzly server. Free; no external service.',
    available: async () => {
      const probed = await (overrides.probe || probeEngines)()
      const engines = probed.engines.map((e) => ({ id: e.id, label: e.label, available: e.available, version: e.version ?? null }))
      return { ok: engines.some((e) => e.available), engines }
    },
    run: overrides.run || runSession,
    responsive: overrides.responsive || runResponsive,
    audit: overrides.audit || runAudit,
  }
}

function validateAdapter(a) {
  if (!a || typeof a.id !== 'string' || !/^[a-z][a-z0-9-]{1,30}$/.test(a.id)) throw new Error('Runner adapter needs a lowercase id')
  if (!['local', 'remote'].includes(a.kind)) throw new Error(`Runner ${a.id}: kind must be local or remote`)
  if (typeof a.available !== 'function') throw new Error(`Runner ${a.id}: missing available()`)
  for (const t of JOB_TYPES) if (typeof a[t] !== 'function') throw new Error(`Runner ${a.id}: missing ${t}()`)
}

function createRunnerRegistry({ adapters = [createLocalAdapter()], defaultId = 'local' } = {}) {
  const map = new Map()
  for (const a of adapters) {
    validateAdapter(a)
    if (map.has(a.id)) throw new Error(`Duplicate runner id: ${a.id}`)
    map.set(a.id, a)
  }
  if (!map.has(defaultId)) throw new Error(`Default runner ${defaultId} is not registered`)
  return {
    defaultId,
    has: (id) => map.has(id),
    get: (id) => map.get(id) ?? null,
    /** Public description of every adapter with its measured availability. Never throws: a broken adapter reports itself unavailable. */
    async describe() {
      return Promise.all([...map.values()].map(async (a) => {
        let status
        try {
          status = await Promise.race([a.available(), new Promise((_, rej) => setTimeout(() => rej(new Error('timed out')), 10000))])
        } catch (err) {
          status = { ok: false, detail: String(err.message).slice(0, 200) }
        }
        return { id: a.id, label: a.label, kind: a.kind, description: a.description ?? '', default: a.id === defaultId, available: Boolean(status.ok), detail: status.detail ?? null, engines: status.engines ?? [], jobTypes: JOB_TYPES }
      }))
    },
  }
}

module.exports = { createRunnerRegistry, createLocalAdapter, JOB_TYPES }
