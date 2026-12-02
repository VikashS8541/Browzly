# Responsive testing and visual comparison (Phase 8)

## Responsive testing

`POST /api/responsive/run` loads one URL at several viewports in one or more real browsers. Each viewport is a **separate page load in its own browser context**, so a page's JavaScript and media queries see that size from the start.

Request: `{ url, engines[], viewports[{id, label?, width, height, profileId?}] (1 to 8, ids unique), fullPage?, observeMs? (0 to 5000) }`. The URL is validated with the same SSRF guard as every other run, and every request the page makes is re-validated. Limits: 6 runs per minute per user, one running run per user, at most 2 viewports loading at once per request, shared global browser concurrency, 40 s per viewport and 150 s per run (viewports that did not start in time are reported as skipped, nothing is silently dropped).

`GET /api/responsive/profiles` lists the device profiles (iPhone SE, iPhone 13, iPhone 15 Pro Max, Pixel 7, Galaxy S9+, iPad Mini, iPad Pro 11, Galaxy Tab S4), built from Playwright's own device descriptors.

**What a profile really is:** viewport size, device pixel ratio, touch, mobile mode and the user agent string applied to Chromium, Firefox or WebKit. It is not the real device, its operating system or its own browser. Firefox has no mobile mode, so profile runs there apply everything except that and say so in the result (`notes`).

Per viewport the server returns a JPEG screenshot in CSS pixels (full page up to 8,000 px; taller pages fall back to the visible area with a note) and measurements taken inside the page by a read-only probe (`browser/layoutChecks.js`):

| Finding | Severity | Rule |
| --- | --- | --- |
| Horizontal scroll | error | the document is wider than the viewport; the widest overflowing elements are named, elements clipped by an `overflow` ancestor or `position: fixed` are ignored |
| No viewport meta tag | warning | viewport 900 px or narrower and no `<meta name="viewport">` |
| Small tap targets | warning | interactive elements under 24 x 24 CSS px at 900 px or narrower (the WCAG 2.2 minimum; inline links in text are exempt) |
| Small text | info | visible text under 12 px |

At most 4,000 elements are inspected per page. Findings use category `css` and are saved to the `diagnostics` table with the session (Test history, `/history/:id`).

## Visual comparison

`POST /api/visual/compare` takes two base64 PNGs and an optional `threshold` (0 to 1, default 0.1, the colour distance below which a pixel counts as unchanged) and returns `diffPercent`, `diffPixels`, changed `regions` (merged 32 px cells, at most 20, largest first), a diff PNG and a `sizeMismatch` object when the sizes differ. It uses `pixelmatch` with anti-aliasing detection. It fetches nothing and never touches the network.

- **Different sizes:** compared over the common area; area that exists in only one image counts as changed. A taller page is never reported as identical.
- **Limits:** PNG signature and header dimensions are checked before decoding, at most 16 megapixels per image, 24 MB of base64 per image, 50 MB request body for this route only (every other route stays at 1 MB, and the larger body is read only after authentication), 20 requests per minute per user. The comparison is synchronous CPU work, so a very large pair blocks the server for a moment; Phase 10 moves heavy work off the request path.
- Captures for comparison come from the normal run endpoint (full page, animations paused, caret hidden, web fonts awaited).

The Visual Comparison page offers: **cross-browser** (a reference engine against each other selected engine), **baselines** (save a screenshot, re-test the page later against it), and **saved comparisons**. Views: side by side, overlay slider, and the diff with region boxes. A pass/fail label compares the result with the chosen allowed difference (default 0.5 % of pixels).

### Storage
Saved screenshots and diff images go to the single `files` bucket with per-file owner permissions; the `screenshots` and `comparisons` tables record them. Each baseline or saved comparison gets its own history session, so deleting it (or the session) removes every stored file. Downloads use the user's JWT, so they work even when the browser blocks third-party cookies. The bucket needs a `create` permission for signed-in users: `npm run appwrite:setup` now sets it (and fixes buckets made by earlier versions).

### Honest limits
- Different browsers render fonts, edges and form controls differently, so some difference between engines is expected. Dynamic content (ads, dates, carousels) and lazy-loaded images differ between any two loads.
- Playwright WebKit is not Safari. Screenshots of pages taller than 12,000 px are limited to the visible area.
- Screenshots from the Responsive page are shown, not stored. Only findings are saved.
