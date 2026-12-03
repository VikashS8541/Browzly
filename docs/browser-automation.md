# Browser automation and SSRF protection (Phase 5)

## Endpoints (all require `Authorization: Bearer <Appwrite JWT>`)

| Method and path | Purpose |
| --- | --- |
| `GET /api/sessions/engines` | Launches each Playwright engine and reports real availability and versions. |
| `POST /api/sessions/validate-url` | Runs the SSRF checks without starting a browser. 422 with a stable `code` when refused. |
| `POST /api/sessions/run` | `{ url, engines: ["chromium","firefox","webkit"], viewport: {width,height}, fullPage? }`. Runs the engines in parallel and returns one result per engine. |

A result contains: final URL, HTTP status, title, content type, engine version, user agent, viewport, redirect chain, navigation timing
(`domContentLoadedMs`, `loadMs`), request count, failed requests, console errors, requests blocked by Browzly, and a PNG screenshot (base64).
Failures are returned per engine with a stable code: `blocked`, `dns_failed`, `connection_refused`, `tls_error`, `timeout`,
`too_many_redirects`, `browser_closed`, `cancelled`, `navigation_failed`.

The web app saves each run to `test_sessions` (status, browsers, viewport, per-engine summary, engine versions, host). Screenshots are shown
but not stored yet (stored screenshots arrive with Phase 8).

## How SSRF is prevented

1. **URL guard** (`backend/src/security/urlGuard.js`): http/https only; no embedded credentials; no control characters; max 2048 chars;
   `localhost`, `*.localhost`, `*.local`, `*.internal`, `metadata.google.internal` refused; IP literals in any notation (decimal, hex, octal,
   IPv4-mapped IPv6) must be globally routable unicast (everything else, including 169.254.169.254, is refused); hostnames are resolved and
   **every** returned address must be public.
2. **Every browser request is re-checked.** The browsers follow redirects inside their own network stack, so Browzly fetches each request itself
   with redirects disabled, validates the redirect target *before* the browser follows it, then hands the response to the browser. Sub-resources,
   iframes, XHR/fetch and WebSocket destinations go through the same check. This was added after a live test showed that routing alone let a
   public URL redirect Chromium, Firefox and WebKit to a private address.
3. **Limits:** one running test per user, global browser concurrency (`MAX_CONCURRENT_BROWSERS`), a queue cap, 12 launched runs per minute per
   user, 20 s navigation timeout, 45 s hard session deadline, 25 MB response cap, full-page screenshots capped at 12,000 px, service workers
   blocked, downloads disabled, TLS errors not ignored, dialogs dismissed. Each session uses an isolated browser context that is always closed;
   a context that will not close restarts that engine.
4. **Cancellation:** closing the request (the Cancel button) aborts the session immediately.
5. `ALLOW_PRIVATE_TARGETS=true` (development only) lets you test your own `localhost` app. It is ignored when `NODE_ENV=production`.

## Known limits (honest)

- DNS is checked just before Node fetches, but a hostile DNS server could still change its answer in that short window (rebinding). Pinning
  the connection to the validated IP is not done; the per-request re-check narrows the window rather than eliminating it.
- Requests are fetched by the Browzly server on the browser's behalf, so networking details (HTTP/2/3, certificate store, proxies) are Node's,
  not the browser's. Page rendering, JavaScript and layout are the real engine's.
- WebRTC is not filtered.
- Rate limits and the per-user run lock are in-memory (per process).
- Playwright WebKit is not Safari. Runs happen on the Browzly server (OS and arch are returned in every response), never on the user's device.

## Lazy-loaded content in full-page captures
Many sites load images and sections only when scrolled into view. For a full-page screenshot (Browser Testing, Responsive, and the Live Inspector preview, which also re-checks on refresh and viewport change) the runner first scrolls the page once from top to bottom (jumping, so smooth-scroll CSS cannot slow it), waits briefly for the images that started loading, returns to the top and then captures. This is bounded: at most 5 s of scrolling, 2.5 s waiting for images, and never beyond the tallest height captured in full, so endless-scroll pages and stuck images cannot stall a test. Consequences: the extra requests the scroll triggers appear in the network log, and images that load only after a long delay, a click or a login can still be missing. Viewport-only captures and the accessibility and performance scans do not scroll (they must measure the page as it loads).
