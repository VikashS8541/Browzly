# Accessibility and performance (Phase 9)

Both checks run through one endpoint and share the browser engines, SSRF guard and limiter used by earlier phases.

## API

`POST /api/audit/run` (signed-in users only)

```json
{ "url": "https://example.com", "engines": ["chromium", "firefox", "webkit"], "viewport": { "width": 1366, "height": 768 }, "checks": ["accessibility", "performance"] }
```

- URL is validated (zod), then `assertSafeUrl` (private, loopback and metadata addresses give 422), and redirects are re-validated in the browser context.
- Limits: 8 audits per minute per user, one active audit per user (a second concurrent call gets 429), viewport width/height 200-4000.
- Response: `{ url, checks, viewport, results[], durationMs, host }`. Each result is `{ ok, engine, status, finalUrl, title, browserVersion, issues, accessibility?, performance? }`. A failing engine returns `ok: false` with an error and does not hide the others.

## Accessibility (axe-core)

- axe-core is injected into the page and run with a 30 s timeout. Results are reduced and bounded: up to 100 rules, 10 elements per rule, plus counts of passes, inapplicable rules and "incomplete" (needs manual review) items.
- Impact maps to finding severity: critical to critical, serious to error, moderate to warning, minor to info. Findings are saved with category `accessibility`.
- Help links are kept only when they point to `https://dequeuniversity.com/` and open with `rel="noopener noreferrer"`.
- Limits to be honest about: automated tools catch roughly a third of accessibility problems. No violations does not mean a page is accessible. Only same-origin iframes are scanned. Only the state after load is scanned (no logged-in or interactive states). axe is DOM based, so results are nearly identical across engines.

## Performance (real browser metrics)

Collected in the page with `PerformanceObserver`, plus navigation and resource timing:

| Metric | Good | Poor |
|---|---|---|
| TTFB | 800 ms | 1800 ms |
| FCP | 1800 ms | 3000 ms |
| LCP | 2500 ms | 4000 ms |
| CLS | 0.1 | 0.25 |
| TBT (estimate) | 200 ms | 600 ms |

- Also reported: DOM size, load time, long tasks, JS heap (Chromium), requests, bytes, failed requests, downloads by type, the largest and slowest requests (bounded log of 1000 requests).
- Extra findings: page weight over 3 MB, DOM over 1500 elements, and any metric rated poor or needs-improvement.
- Engine support: Chromium measures everything. Firefox and WebKit do not expose layout-shift or long-task entries, so CLS and TBT are `null` and listed as unsupported, shown as "Not reported". WebKit may report no TTFB (a zero is treated as not measured). Nothing is estimated or invented.
- This is lab data from a single load on the Browzly server, on its network and CPU. It is not field data and varies between runs.

## Persistence

The result is shown immediately. Findings are then saved to the `diagnostics` table under a `test_sessions` row (config kind `audit`), with query strings masked. A saving failure shows a toast but never hides the result. Only the latest run is held in the page (`auditStore`); full axe output and metrics are not stored.

## Tests

Backend: pure reducers and thresholds, real-browser runs in the 3 engines against a local fixture (axe violations, long task busy loop after load), route auth/validation/limits. Frontend: both pages, filters, empty states, engine failures.
