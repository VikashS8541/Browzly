/**
 * Many pages load images, icons and whole sections only when they scroll into view (loading="lazy",
 * IntersectionObserver reveals). A browser that never scrolls shows them as blank boxes, and so would a
 * full-page screenshot. Before a full-page capture we scroll down the page once, in steps, like a visitor
 * would, then return to the top and let the newly requested images finish.
 *
 * Bounded on purpose: it never scrolls past `maxHeight` (the tallest page we capture in full), spends at most
 * `budgetMs` scrolling and `imageWaitMs` waiting for images, so endless-scroll pages and slow images cannot
 * stall a test. Failures are ignored: a capture without the extra content is better than no capture.
 */
const DEFAULT_BUDGET_MS = 5000
const DEFAULT_IMAGE_WAIT_MS = 2500

async function loadLazyContent(page, { maxHeight, budgetMs = DEFAULT_BUDGET_MS, imageWaitMs = DEFAULT_IMAGE_WAIT_MS } = {}) {
  await page
    .evaluate(
      async ({ maxHeight, budgetMs, imageWaitMs }) => {
        const jump = (y) => window.scrollTo({ top: y, left: 0, behavior: 'instant' }) // ignore CSS scroll-behavior: smooth
        const start = Date.now()
        const step = Math.max(200, Math.floor(window.innerHeight * 0.75))
        for (let y = 0; Date.now() - start < budgetMs; y += step) {
          if (y >= Math.min(document.documentElement.scrollHeight, maxHeight)) break
          jump(y)
          await new Promise((resolve) => setTimeout(resolve, 100))
        }
        jump(0)
        const pending = [...document.images].filter((img) => !img.complete)
        const settled = Promise.all(
          pending.map((img) => new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true })
            img.addEventListener('error', resolve, { once: true })
          })),
        )
        await Promise.race([settled, new Promise((resolve) => setTimeout(resolve, imageWaitMs))])
      },
      { maxHeight, budgetMs, imageWaitMs },
    )
    .catch(() => {})
  await page.waitForLoadState('networkidle', { timeout: 2000 }).catch(() => {})
}

module.exports = { loadLazyContent }
