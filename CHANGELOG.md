# Changelog

## Unreleased

### QA fixes (2026-12-03)
- Fixed: lazy-loaded images, icons and scroll-reveal sections appeared as blank boxes in full-page screenshots (Browser Testing, Responsive, and so Visual Comparison), because the page was never scrolled. Before a full-page capture (including every Live Inspector preview, refresh and viewport change) the page is now scrolled through once in steps (bounded: at most 5 s of scrolling and 2.5 s waiting for images, never past the tallest capturable height) and returned to the top. Viewport-only captures and accessibility/performance scans are unchanged.
- Added: delete a test session from Test history (confirmation first; also removes its findings, screenshots, comparisons and saved reports with their files). Other session lists stay read-only.
- Fixed: the project "Test" button now applies the project's saved browser configuration (browsers and viewport); the Testing page has a "Saved configuration" selector when the chosen project has any.
- Fixed: 1440 x 900 and 1366 x 768 were listed twice in the viewport dropdowns; every size now appears once (Desktop: 1920x1080, 1680x1050, 1280x720; Laptop: 1536x864, 1440x900, 1366x768).

### Post-Phase-12 cleanup (2026-12-03)
- Removed: unused packages `react-resizable-panels` and frontend `prettier` (no import, script or config); the stale Vite template text in frontend/README.md was replaced with a short pointer.
- Changed (no behaviour change): the socket client is loaded on demand (first-load JavaScript 566 kB to 526 kB); the duplicated per-user key, rate-limit gate and private-target switch in the backend routes now live in one place each (middleware/rateLimit.js, security/allowPrivate.js).

### Phase 12 — QA, security review and deploy prep (2026-12-03)
- Security: fixed the frontend `ws` denial-of-service advisory via an override (0 vulnerabilities in both packages); removed unused `bullmq`, `ioredis`, `REDIS_URL` and `@monaco-editor/react`.
- Added: route-authentication, headers/CORS/body-limit and production-mode tests; SSRF matrix over every URL entry point; cross-browser UI check with axe (Chromium, Firefox, WebKit; gated by RUN_E2E=1).
- Fixed (found by running Browzly's own axe check on its UI): light-theme contrast of success/warning colours and sidebar group labels, and the account link's accessible name.
- Added: backend Dockerfile and .dockerignore, frontend/vercel.json (SPA rewrite, security headers, CSP), GitHub Actions CI, docs/deployment.md, docs/security.md, docs/qa.md. Removed the empty infrastructure folder.

### Phase 11 — Reports and runner adapters (2026-12-03)
- Added: Reports page (preview from saved findings, PDF and JSON download, saved copies in Appwrite Storage with download and delete), PDF export through `POST /api/reports/pdf` (strict validation, escaped HTML, no script or network while rendering, rate limit and per-user lock), "Create a report" link on session findings.
- Added: runner adapter registry and `GET /api/runners`, optional `runner` on `POST /api/jobs`, Test runners card in Settings; the local Playwright runner is the only adapter (free, no external service).
- Fixed: stale empty session list on the Reports page after a new run; PDF table wrapping.
- Changed: the Reports navigation entry is no longer a placeholder.
- Added: docs/reports-runners.md.

### Phase 10 — Job queue, live progress and cancellation (2026-12-03)
- Added: job queue API (/api/jobs), FIFO queue with per-user and global limits, Socket.IO live updates (JWT-authenticated, per-user rooms), real progress from the runners, server-side cancellation, progress panel with queue position and Cancel on every test page.
- Fixed: cancelling a running responsive/audit/run job could leave browser contexts open and keep loading pages (memory growth); runners now stop starting work and close late contexts after a cancel.
- Added: the JOB_QUEUE_MAX setting, docs/queue-realtime.md, and socket.io-client as a backend dev dependency for tests.

### Phase 9 — Accessibility and performance (2026-12-02)
- Added: axe-core accessibility scans (impact-based findings, needs-review items, Deque help links) and real-browser performance metrics (TTFB, FCP, LCP, CLS, TBT, resources, DOM) across Chromium, Firefox and WebKit; `POST /api/audit/run` with SSRF guard, rate limit and one active audit per user.
- Added: Accessibility and Performance pages, findings saved to the `diagnostics` table; honest "Not reported" for metrics an engine does not expose.
- Added: `docs/accessibility-performance.md`; dependency `axe-core`.

### Phase 8 — Responsive testing and visual comparison (2026-12-02)
- Added: responsive runs (up to 8 viewports x 3 engines, device profiles, landscape, custom sizes) with real layout measurements (horizontal scroll with culprits, tap targets, small text, missing viewport meta) saved as findings; Responsive Testing page.
- Added: pixel comparison API (pixelmatch, regions, size-mismatch handling, strict input limits), Visual Comparison page (cross-browser, baselines, re-test, saved comparisons, side-by-side / overlay / diff views), screenshots and diffs stored in Appwrite Storage with per-file owner permissions.
- Fixed: the `files` bucket had no create permission, so uploads would have failed with 401; `npm run appwrite:setup` now sets it and repairs existing buckets.
- Changed: run screenshots pause animations, hide the caret and wait for web fonts so repeated captures are comparable.
- Added: `docs/responsive-visual.md`.

### Phase 7 — JavaScript and network diagnostics (2026-12-02)
- Added: full per-engine collection of console output, uncaught errors, unhandled promise rejections and a network log (timing, size, headers, redirects, failure reasons) with server-side header redaction; derived findings (JS errors, failed requests, 4xx/5xx, CORS/CSP, mixed content, slow and large responses).
- Added: JavaScript diagnostics page (cross-engine grouping, filters, stacks), Network inspector page (filters, sorting, waterfall, details), session findings page, findings saved to the `diagnostics` table with query strings masked, history rows link to findings.
- Added: `observeMs` and `screenshot` run options, shared run hook and store, `docs/diagnostics.md`.

### Phase 6 — Live inspector and CSS playground (2026-12-02)
- Added: inspector sessions API (open, DOM tree, pick, element details, CSS injection, viewport resize, close), Live Inspector page, CSS Playground page with Before/After and saved experiments, shared SSRF-guarded browser context.
- Security: no user code is evaluated (fixed inspection functions only), injected CSS network requests are validated, sessions are owner-only with idle/lifetime expiry and caps.
- Added: `INSPECTOR_MAX_SESSIONS`, `docs/inspector.md`.

### Phase 5 — Browser automation and SSRF protection (2026-12-02)
- Added: URL guard, Chromium/Firefox/WebKit engine manager, session runner with screenshots, redirects, timing and console/network collection, cancellation and cleanup, authenticated sessions API, Browser Testing page with results saved to Test History.
- Security: every browser request, redirect hop and WebSocket is validated; found and fixed a redirect-to-private-address bypass during live testing.
- Added: `ALLOW_PRIVATE_TARGETS` (development only), `docs/browser-automation.md`.

### Phase 4 — Dashboard, projects and history (2026-12-02)
- Added: projects (create, edit, archive/restore, cascade delete), saved URLs, browser configurations, search/status filter/pagination.
- Added: real dashboard metrics and trend chart, Test History with filters and pagination, modal/confirm/select/pagination/toast primitives.
- Fixed: sign-out failures are now shown to the user; next user is no longer redirected to the previous user's last page.
- Added: 39 frontend tests (73 total) and a live two-user isolation run.

### Phase 3 — Appwrite and authentication (2026-12-02)
- Added: declarative Appwrite schema (10 tables, 1 bucket) and an idempotent `npm run appwrite:setup` script; owner-only row security.
- Added: backend JWT auth middleware (`/api/me`), rate limiting, trust-proxy in production.
- Added: register, login, logout, sign out everywhere, forgot/reset password, protected and guest routes, session restore and expiry handling, settings page (profile, password, theme), header user menu.
- Added: live Appwrite integration test (gated by `RUN_E2E=1`), 22 new frontend tests, 7 new backend tests, README, docs/appwrite.md, TROUBLESHOOTING.md.
- Changed: storage uses a single `files` bucket (Appwrite free plan limit). Settings is now a real page.

### Phase 2 — Design system and application shell (2026-12-02)
- Added: glass design system with tokenised light/dark themes (CSS variable RGB channels wired into Tailwind v3), persisted theme with pre-paint script (no wrong-theme flash), OS preference on first visit.
- Added: responsive app shell — collapsible desktop rail sidebar, mobile/tablet drawer (focus moves in, Escape closes, scroll lock, focus restored), skip link, sticky header with live backend status.
- Added: UI primitives (Button, Card, Badge, Input, Skeleton, Spinner, StatCard, PageHeader), feedback components (EmptyState, ErrorState, ErrorBoundary, PageLoader), Browzly logo/favicon.
- Added: Dashboard (URL quick-start with zod validation, empty-state metrics — no fake numbers), honest "planned" pages for the other 12 sections, 404 page, dev-only `/dev/ui` gallery.
- Added: 12 frontend tests (routing, theme persistence, form validation, backend status, empty/error states).
- Dependencies: removed `@vitejs/devtools*`, `@types/react*`; added dev-only `jsdom`, `@testing-library/user-event`.

### Phase 1 — Foundation (2026-12-02)
- Backend skeleton (Express 5, Helmet, CORS, pino, zod env validation, `/api/health`), env templates, Playwright browsers installed.
