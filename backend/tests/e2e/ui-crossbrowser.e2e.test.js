/**
 * Cross-browser UI check of Browzly itself (Chromium, Firefox, WebKit), against the running dev servers.
 * Skipped unless RUN_E2E=1. Needs: backend on :4000, frontend on :5173, and the throwaway user in the
 * git-ignored backend/.env.e2e (created by appwrite-auth.e2e.test.js).
 *   RUN_E2E=1 npm test -- tests/e2e/ui-crossbrowser
 * Per engine it signs in, visits every page, and checks: no console or page errors, no horizontal
 * overflow at 8 widths in both themes. In Chromium it also runs axe-core on every page in both themes
 * and fails on serious or critical accessibility violations (Browzly tests itself with its own method).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const { chromium, firefox, webkit } = require('playwright')
const axeSource = require('axe-core').source

const run = process.env.RUN_E2E === '1' ? describe : describe.skip
const BASE = process.env.UI_BASE || 'http://localhost:5173'
const CRED_FILE = path.resolve(import.meta.dirname, '../../.env.e2e')
const PAGES = ['/', '/projects', '/testing', '/inspector', '/css-playground', '/responsive', '/visual', '/accessibility', '/performance', '/javascript', '/network', '/history', '/reports', '/settings', '/nope-not-a-page']
const WIDTHS = [1920, 1366, 1024, 768, 430, 390, 375, 320]
const ENGINES = { chromium, firefox, webkit }
const IGNORED_CONSOLE = /favicon|Failed to load resource.*(401|404)/i

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(400)
}

async function setTheme(page, theme) {
  const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  if ((theme === 'dark') !== isDark) await page.getByRole('button', { name: /Switch to (light|dark) theme/ }).first().click()
}

run('Browzly UI across browsers', () => {
  const creds = fs.existsSync(CRED_FILE) ? JSON.parse(fs.readFileSync(CRED_FILE, 'utf8')).a : null

  for (const [name, type] of Object.entries(ENGINES)) {
    describe(name, () => {
      let browser, context, page
      const errors = []

      beforeAll(async () => {
        expect(creds, 'run tests/e2e/appwrite-auth.e2e.test.js first to create the test users').toBeTruthy()
        browser = await type.launch()
        context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' })
        page = await context.newPage()
        page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 200)}`))
        page.on('console', (m) => {
          if (m.type() === 'error' && !IGNORED_CONSOLE.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`)
        })
        await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
        await page.getByLabel('Email').fill(creds.email)
        await page.getByLabel('Password').fill(creds.password)
        await page.getByRole('button', { name: 'Sign in' }).click()
        await page.waitForURL(`${BASE}/`, { timeout: 30000 })
      }, 90000)

      afterAll(async () => {
        await browser?.close()
      })

      it('every page renders and produces no console or page errors', async () => {
        for (const p of PAGES) {
          await page.goto(BASE + p, { waitUntil: 'domcontentloaded' })
          await settle(page)
          expect(await page.locator('main').count(), `${name} ${p}: main landmark`).toBeGreaterThan(0)
          expect((await page.locator('body').innerText()).trim().length, `${name} ${p}: not blank`).toBeGreaterThan(20)
        }
        expect(errors).toEqual([])
      }, 180000)

      it('no horizontal overflow at 8 widths in both themes', async () => {
        const overflow = []
        for (const theme of ['dark', 'light']) {
          await page.setViewportSize({ width: 1440, height: 900 })
          await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
          await settle(page)
          await setTheme(page, theme)
          for (const p of PAGES) {
            await page.setViewportSize({ width: 1440, height: 900 })
            await page.goto(BASE + p, { waitUntil: 'domcontentloaded' })
            await settle(page)
            for (const w of WIDTHS) {
              await page.setViewportSize({ width: w, height: 800 })
              await page.waitForTimeout(120)
              const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
              if (sw > iw) overflow.push(`${theme} ${p} @${w} (${sw}>${iw})`)
            }
          }
        }
        await page.setViewportSize({ width: 1440, height: 900 })
        expect(overflow).toEqual([])
      }, 600000)

      if (name === 'chromium') {
        it('axe finds no serious or critical violations on any page, in both themes', async () => {
          const bad = []
          for (const theme of ['dark', 'light']) {
            await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
            await settle(page)
            await setTheme(page, theme)
            for (const p of PAGES) {
              await page.goto(BASE + p, { waitUntil: 'domcontentloaded' })
              await settle(page)
              await page.evaluate(axeSource)
              const res = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }))
              for (const v of res.violations) {
                if (v.impact === 'serious' || v.impact === 'critical') bad.push(`${theme} ${p}: ${v.id} (${v.impact}) x${v.nodes.length} ${v.nodes[0].target.join(' ')}`)
              }
            }
          }
          expect(bad).toEqual([])
        }, 300000)
      }
    })
  }
})
