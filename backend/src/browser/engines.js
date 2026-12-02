const os = require('node:os')
const { chromium, firefox, webkit } = require('playwright')
const logger = require('../config/logger')

const LAUNCHERS = { chromium, firefox, webkit }
const ENGINE_IDS = Object.keys(LAUNCHERS)

// Honest names: these are Playwright's builds, not the consumer browsers.
const LABELS = {
  chromium: 'Chromium (Playwright build)',
  firefox: 'Firefox (Playwright build)',
  webkit: 'WebKit (Playwright build, not Safari)',
}

const browsers = new Map() // engine -> Promise<Browser>

/** One shared browser process per engine; sessions get isolated contexts. Relaunches after a crash. */
async function getBrowser(engine) {
  if (!LAUNCHERS[engine]) throw Object.assign(new Error(`Unknown engine: ${engine}`), { status: 400 })
  const existing = browsers.get(engine)
  if (existing) {
    const b = await existing.catch(() => null)
    if (b?.isConnected()) return b
    browsers.delete(engine)
  }
  const launching = LAUNCHERS[engine].launch({ headless: true }).then((b) => {
    b.on('disconnected', () => {
      if (browsers.get(engine) === launching) browsers.delete(engine)
    })
    return b
  })
  browsers.set(engine, launching)
  try {
    return await launching
  } catch (err) {
    browsers.delete(engine)
    logger.warn({ engine, err: String(err.message).split('\n')[0] }, 'browser launch failed')
    throw err
  }
}

/** Really launches each engine and reports its version, so availability is measured, not assumed. */
async function probeEngines() {
  const host = { platform: process.platform, release: os.release(), arch: process.arch }
  const engines = await Promise.all(
    ENGINE_IDS.map(async (id) => {
      try {
        const b = await getBrowser(id)
        return { id, label: LABELS[id], available: true, version: b.version() }
      } catch (err) {
        return { id, label: LABELS[id], available: false, error: String(err.message).split('\n')[0].slice(0, 200) }
      }
    }),
  )
  return { engines, host }
}

async function closeBrowser(engine) {
  const p = browsers.get(engine)
  browsers.delete(engine)
  if (p) await p.then((b) => b.close()).catch(() => {})
}

async function closeAllBrowsers() {
  const all = [...browsers.values()]
  browsers.clear()
  await Promise.all(all.map((p) => p.then((b) => b.close()).catch(() => {})))
}

module.exports = { getBrowser, closeBrowser, probeEngines, closeAllBrowsers, ENGINE_IDS, LABELS }
