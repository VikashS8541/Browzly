# Browzly — Project Status

_Last updated: 2026-12-02_

## Environment (audited)
- Node v24.16.0, npm 11.13.0, git 2.54, Windows 11
- Frontend: React 19.3, Vite 8.4, **Tailwind CSS 3.4 (PostCSS)**, Appwrite SDK 29.5
- Backend: Express 5.3, Playwright 1.65.2, node-appwrite 32.6, Socket.IO 4.8 (BullMQ/ioredis removed in Phase 12)
- Playwright browsers: Chromium / Firefox / WebKit download started (see Phase 1 notes)

## Audit findings
1. **Tailwind v3 is installed, not v4.** `@tailwindcss/vite` is not installed. Staying on v3 (it works, has class-based dark mode via `tailwind.config.js`); no migration needed.
2. Frontend has only the Vite starter (`Hello world`). Backend had no source files; a skeleton (Express + Helmet + CORS + pino + env validation + `/api/health`) was added in Phase 1.
3. `socket.io`, `socket.io-client`, `bullmq`, `ioredis` were installed but not in the prompt's audit list. Update (Phase 12): `socket.io` and `socket.io-client` are used; `bullmq` and `ioredis` were never used and were removed.
4. Missing packages needed by planned features (NOT installed yet; will be added in the phase that uses them):
   - Backend: `axe-core` or `@axe-core/playwright` (Phase 9), `pixelmatch` + `pngjs` (Phase 8), a PDF generator, e.g. Playwright's own `page.pdf()` (no new dependency needed — preferred).
   - Frontend: none known yet.
5. Dev-only extras present: `@vitejs/devtools*` (3 packages) were added by the Vite template; they are not needed → candidate for removal.
6. Backend `.gitignore` is covered by the root one (`node_modules`, `.env*`, `dist`). Note `.env.*` also ignores `.env.example` — **needs fixing** so templates get committed.

## Dependency audit
| Package | Side | Used for | Verdict |
|---|---|---|---|
| react, react-dom, vite, @vitejs/plugin-react | FE | App shell | Keep |
| react-router-dom | FE | Routing/protected routes | Keep |
| @tanstack/react-query | FE | Server state/caching | Keep |
| zustand | FE | Theme, UI, inspector state | Keep |
| appwrite | FE | Auth + user-facing data | Keep |
| lucide-react | FE | Icons | Keep |
| tailwindcss, postcss, autoprefixer | FE | Styling (v3) | Keep (`@tailwindcss/vite` not needed with v3) |
| @monaco-editor/react | FE | (was planned for CSS Playground; never used) | Removed in Phase 12 |
| react-resizable-panels | FE | (planned for a resizable inspector; never used) | Removed in the post-Phase-12 cleanup |
| recharts | FE | Dashboard charts | Keep |
| react-hook-form, @hookform/resolvers, zod | FE | Forms + validation | Keep |
| socket.io-client | FE | Live progress | Keep |
| eslint + plugins, globals, @eslint/js, prettier | FE | Quality | Keep |
| vitest, @testing-library/* | FE | Tests | Keep (jsdom env still to add) |
| @types/react, @types/react-dom | FE | Editor hints only (JS project) | Optional – remove |
| @vitejs/devtools, -rolldown, -vite | FE | Vite devtools (template extra) | Remove |
| express, cors, helmet, dotenv, zod | BE | API, security, config | Keep |
| playwright | BE | Browser automation | Keep |
| node-appwrite | BE | Privileged Appwrite ops | Keep |
| pino, pino-http | BE | Logging | Keep |
| ipaddr.js | BE | SSRF IP range checks | Keep |
| rate-limiter-flexible | BE | Rate limiting | Keep |
| p-limit | BE | Browser concurrency | Keep |
| socket.io | BE | Real-time events | Keep |
| bullmq, ioredis | BE | (planned queue mode; not built) | Removed in Phase 12 |
| nodemon | BE | Dev server | Keep |
| eslint, prettier, vitest, supertest | BE | Quality/tests | Keep |

Removed in Phase 1 (done): @vitejs/devtools, @vitejs/devtools-rolldown, @vitejs/devtools-vite, @types/react, @types/react-dom.
Added in Phase 2 (dev only): jsdom (Vitest DOM env), @testing-library/user-event.

Original removal plan:
```
cd frontend
npm uninstall @vitejs/devtools @vitejs/devtools-rolldown @vitejs/devtools-vite @types/react @types/react-dom
```
(Not yet executed — pending your OK because `vite.config.js` references `devtools`.)

## Roadmap
- [x] Phase 1 — Audit + foundation (done; Chromium/Firefox/WebKit installed and launch-tested)
- [x] Phase 2 — Design system + app shell (done; see Phase 2 verification below)
- [x] Phase 3 — Appwrite + auth (done; see Phase 3 verification below)
- [x] Phase 4 — Dashboard + projects + history foundation (done; see Phase 4 verification below)
- [x] Phase 5 — Browser automation + SSRF-safe URL validation (done; see Phase 5 verification below)
- [x] Phase 6 — Live inspector + CSS playground (done; see Phase 6 verification below)
- [x] Phase 7 — JS + network diagnostics (done; see Phase 7 verification below)
- [x] Phase 8 — Responsive + visual regression (done; see Phase 8 verification below)
- [x] Phase 9 — Accessibility + performance (done; see Phase 9 verification below)
- [x] Phase 10 — Socket.IO progress, cancellation, queue (done; see Phase 10 verification below)
- [x] Phase 11 — Reports, runner/provider adapters (done; see Phase 11 verification below)
- [x] Phase 12 — QA, security review, deploy prep (done; see Phase 12 verification below)

## Known limitations (so far)
- Playwright WebKit on Windows is not real Safari; real iOS/Safari testing needs macOS/devices.

## Phase 2 verification (2026-12-02)
- Real browser: dashboard + deep link + theme toggle verified in the connected Chrome (theme persists across reload, no console errors, backend status "online" via CORS).
- The connected Chrome ignores window resizing, so responsive checks used the project Playwright (Chromium) at 1920, 1440, 1366, 1024, 768, 430, 390, 375, 320 in light AND dark on /, /testing, /dev/ui: **no horizontal overflow, no console/page errors**, correct theme class. Drawer (<1024px): focus enters drawer, Escape closes, link navigation closes it.
- Screenshots reviewed by eye at 320, 390 (drawer), 768, 1366 (collapsed rail). Fixed: translucent mobile drawer in light theme; header label on dev route.
- Frontend: lint clean, 12/12 tests pass, production build OK. Backend: lint clean, 2/2 tests pass.
- Not covered yet: Firefox/WebKit rendering of the UI (Phase 12 E2E), automated axe accessibility audit (Phase 9 package), real touch devices.

## Known limitations
- Nav pages for later phases are honest "Not built yet" placeholders (labelled with their phase), not working features.
- Dashboard "Local test engines" card is static copy, not a live engine probe (live probe comes with Phase 5).
- Backend status badge is hidden below 640px to save header space.

## Phase 3 verification (2026-12-02)
- Appwrite (Singapore) project provisioned: database `browzly`, 10 tables (row security on, owner-only rows), 1 storage bucket `files`. `npm run appwrite:setup` is idempotent (second run created nothing).
- Free-plan finding: Appwrite Cloud free allows **one bucket**, so screenshots, diffs and reports share `files` (the earlier two-bucket design was dropped).
- Backend: Bearer-JWT verification middleware (no API key involved), 60 s cache, 401 vs 503 distinction, per-IP rate limiting. 9 unit tests pass.
- Frontend: register, login, logout, sign out everywhere, forgot/reset password, protected + guest routes with return-to, session restore on load, session-expiry handling, profile + password + theme settings. 34 unit tests pass.
- Live integration test (`RUN_E2E=1`, real Appwrite): 7/7 pass: valid JWT accepted, missing/malformed/tampered JWT rejected, user B cannot read/list/update/delete user A's row, anonymous cannot read, files bucket closed to other users.
- Real-browser UI flow (Playwright Chromium, 18 checks): protected redirect with return-to, validation, wrong-password message, login, reload persistence, guest bounce, profile update, password validation, browser JWT accepted by backend, logout, forgot-password non-revealing message, reset page without params, removed-session redirect, no overflow on login/register/forgot at 8 widths x 2 themes, no console errors (expected Appwrite 401s excluded). All pass.
- Not verified: the password-reset email round trip (needs a real inbox), registering through the UI with a brand-new account (the account was created through the API by the integration test; the UI form is covered by unit tests and its validation by the browser run), Firefox/WebKit UI.

## Known limitations (Phase 3)
- Two throwaway test users (`browzly-e2e-*@example.com`) exist in the Appwrite project from the integration test; the API key has no `users.write` scope by design, so delete them in the console if wanted.
- Email changes and email verification are not implemented yet.
- The API key was pasted into chat during setup; consider rotating it in the Appwrite console (Overview, API keys) and updating backend/.env.
- Dashboard still shows no data; projects/history arrive in Phase 4.

## Phase 4 verification (2026-12-02)
- Built: real dashboard (counts, pass/fail, findings by type, browser usage, 14-day trend chart, recent activity and projects), project CRUD with archive/restore and cascade delete, saved URLs (http/https only, duplicates rejected), browser configurations (engines + viewport presets or custom), Test History with project/status/URL filters and pagination. Every number comes from Appwrite rows; with no data the pages show empty states, never sample data.
- Sign-out now reports failures (e.g. Appwrite rate limit) instead of failing silently; signing out no longer sends the next user to the previous user's last page.
- Frontend: lint clean, 73/73 tests pass, production build OK. Backend: lint clean, 9 tests pass (7 gated live tests unchanged).
- Live run against real Appwrite (Playwright Chromium, two throwaway users, 40+ checks, all pass): empty states, validation, create/rename/archive, URL validation and duplicate rejection, persistence after reload, pagination (12 + 2), archived/active filters, search (word and partial), dashboard counts matching seeded data (18 sessions, 10 passed, 5 failed, findings by type, per-browser usage, 3 sites, avg load 1850 ms), history paging/filters, no horizontal overflow (4 pages x 8 widths x 2 themes plus dialog bounds), dialog focus/Escape, **user B sees none of user A's projects/history/dashboard, cannot open, update or delete A's project (401)**, A's project survives, cascade delete leaves zero child rows, test data fully cleaned.

## Known limitations (Phase 4)
- Website counts on project cards cover the first 100 website rows; dashboard "websites tested", browser usage and trend use the latest 100 sessions (totals and pass/fail counts are exact).
- The chart is a lazy 418 kB chunk (Recharts); it only loads on the dashboard.
- Load time stays empty until Phase 9 records performance metrics. Sessions are created by the testing engine from Phase 5; until then History is empty for real users (the live run seeded temporary rows and removed them).
- Appwrite rate-limits sign-ins and session deletes; heavy scripted use can hit 429 (the UI now says so).
- The two e2e users still exist; delete them in Appwrite Auth, Users, once verification is accepted. Disable unused auth methods before deployment.

## Phase 5 verification (2026-12-02)
- Built: SSRF URL guard, Playwright engine manager (Chromium, Firefox, WebKit with real version probe), session runner (navigation, metadata, redirects, timing, console/network collection, PNG screenshot, cancellation, cleanup), authenticated API (`/api/sessions/engines|validate-url|run`), and the real Browser Testing page that saves each run to Test History. Details: docs/browser-automation.md.
- Backend: lint clean, tests pass (URL guard matrix of about 60 cases, route auth/validation/rate/lock tests, and real-browser tests in all three engines against a local fixture site covering metadata, screenshot, redirects, 404, refused connection, cancel, default-deny of private targets). Frontend: lint clean, 82 tests pass, build OK.
- **Live security finding fixed:** a live test through a public redirector showed Chromium, Firefox and WebKit followed a redirect to a private address (the private server was hit). Requests are now fetched with redirects disabled and each redirect target is validated first; the same test now shows zero private hits and a clear "blocked" result in all three engines.
- Live API run (real Appwrite JWT, real internet, 15 checks, all pass): 17 direct SSRF URLs refused (localhost, 127.x, decimal/hex IPs, IPv6 loopback and IPv4-mapped, 169.254.169.254, metadata host, RFC1918, file/ftp/javascript, embedded credentials, DNS names resolving to 127.0.0.1); public-to-private redirect blocked; example.com loads in all 3 engines with distinct versions, user agents and real PNG screenshots at 390 px; HTTP 404 reported with its status; non-existent host and invalid TLS certificate reported cleanly; concurrent second run refused (429); oversized viewport rejected; no secrets or server paths in responses.
- Live UI run (Playwright, 19 checks, all pass): real engine list with versions and the honest WebKit label, URL validation, SSRF refusal message, 3-engine run with result cards and screenshots, screenshot dialog, run saved to History linked to the chosen project with measured load time and engine versions, Dashboard average load time now real, project "Test" deep link, Cancel (recorded as cancelled, runner immediately reusable), no horizontal overflow at 8 widths x 2 themes, no console errors, test data cleaned up.

## Known limitations (Phase 5)
- Residual DNS-rebinding window and server-side fetching (see docs/browser-automation.md). WebRTC is not filtered.
- Run screenshots are returned to the page; only screenshots you save as baselines or comparisons are stored (Phase 8). Findings are persisted (Phase 7); the full network log and console are shown but not stored.
- One run per user at a time; limits are in-memory (a Redis limiter comes with Phase 10 if the backend is scaled out).
- A Phase 5 throwaway Appwrite user (browzly-e2e-a-...@example.com) exists again; delete it in Auth, Users when done.

## Phase 6 verification (2026-12-02)
- Built: inspector session manager (one SSRF-guarded browser page per session, idle/lifetime expiry, serialised operations), `/api/inspector` API, Live Inspector page (preview, click-to-select with outline, DOM tree, box model, grouped and filterable computed styles, responsive viewport presets/custom/rotate) and CSS Playground page (editor, Apply / Ctrl+Enter / live mode, rule count, Before/After, reset, selector insertion, saved experiments in the `css_snippets` table). The SSRF guard was extracted into `guardedContext.js` and is shared with test runs. Details: docs/inspector.md.
- Backend: lint clean, 102 tests pass (13 new: real-browser inspector tests in Chromium, Firefox and WebKit for DOM, element styles, picking, CSS injection and reset, media-query re-run on resize, ownership, replacement, cap, idle expiry, clean failures, plus route auth/validation). Frontend: lint clean, 97 tests pass (15 new), build OK.
- Live API run (real Appwrite JWTs for two users, real internet, 19 checks, all pass): 7 SSRF URLs and a public-to-private redirect refused; in all three engines open, DOM tree, element styles, CSS injection changes the computed style (16px to 61px, colour to red) and pixels, viewport resize, pick; injected style hidden from the tree; CSS `url(http://127.0.0.1...)` blocked; second user gets 404 for dom/css/element/pick/viewport/delete of the first user's session and the owner's session survives; malformed ids/bodies and oversized CSS rejected; close releases the session; opening a new session replaces the old.
- Live UI run (Playwright, about 30 checks, all pass): refused metadata and redirect URLs, preview, DOM tree, selection outline, click-to-pick, filter, 390 and rotated viewports, session carried from Inspector to Playground, Before/After, invalid CSS shows 0 rules, live mode, injected CSS visible in computed styles, experiment saved/reloaded/deleted in Appwrite, Firefox and WebKit sessions (honest labels), end session, no horizontal overflow on both pages at 8 widths x 2 themes, no console errors.
- Real-world finding: example.com no longer contains an h1, which the tests initially assumed; the tests now use the structure they actually receive.

## Known limitations (Phase 6)
- The preview is a screenshot, not a streamed live view; no hover/scroll/typing in it. Matched-rule origins are not shown, only computed values. Shadow DOM and cross-origin iframes are not traversed; the DOM tree is capped at 2,500 elements.
- Sessions are in memory (a backend restart ends them) and the "Before" view exists only at its capture viewport.
- The Phase 5 throwaway Appwrite users still exist (browzly-e2e-a/b); delete them in Auth, Users when done.

## Phase 7 verification (2026-12-02)
- Built: full diagnostics collection in the runner (console, uncaught errors, unhandled rejections, 1000-entry network log with timing, size, redacted headers, redirects and failure reasons), derived findings, `observeMs`/`screenshot` options, JavaScript diagnostics, Network inspector and Session findings pages, persisted findings with masked URLs, history links. Details: docs/diagnostics.md.
- Backend: lint clean, 113 tests pass (real-browser fixture tests in Chromium, Firefox and WebKit for console, uncaught errors, rejections, 404/500, redacted Set-Cookie, refused connections; pure tests for findings, summary and redaction). Frontend: lint clean, 107 tests pass (10 new for masking, finding rows, grouping, filters, sorting, both pages), build OK.
- Live API run (real JWT, real internet): httpbin.dev/status/500 gives a critical HTTP 500 finding in Chromium, Firefox and WebKit; bbc.com in Chromium returned 209 requests with real console errors (ad-tech TypeErrors), a 502 on a beacon and deprecation warnings.
- Live UI run (Playwright, 17 checks, all pass): private URL refused, bbc.com console events listed, level/source/search filters, the same run opened on the Network inspector (170+ real requests), type and status filters, sort, details with redacted headers, findings persisted in Appwrite and listed on the session page with no query strings, category filter, history link, no horizontal overflow on both pages at 8 widths x 2 themes (real theme toggle), no console errors.
- Real-world findings: WebKit reports an HTTP 500 document as a load failure (diagnostics still captured); a site's own errors vary between runs, so live checks assert behaviour rather than fixed counts.

## Known limitations (Phase 7)
- Only findings are persisted, not the complete network log or console. Caps: 1000 requests, 300 console entries per engine, 200 saved findings per run.
- Masking handles URL query strings only; console text can still contain sensitive content. Response bodies are not captured.
- Timings are measured on the Browzly server, not on your device or network.
- The Phase 5 throwaway Appwrite users (browzly-e2e-a/b) still exist; delete them in Auth, Users when done.

## Phase 12 verification (2026-12-03)
- Security review (details and evidence: docs/security.md): frontend `ws` high-severity advisory fixed with an override (no breaking downgrade), both packages now report 0 vulnerabilities; unused `bullmq`, `ioredis`, `REDIS_URL` and `@monaco-editor/react` removed; new committed tests for route authentication across every mounted route, headers/CORS/body limits, a production-mode child process (ignores `ALLOW_PRIVATE_TARGETS`, HSTS, CORS) and an SSRF matrix (22 hostile URLs x 8 entry points, none reached a browser).
- QA (docs/qa.md): committed cross-browser UI check (Chromium, Firefox, WebKit; every page; console errors; overflow at 8 widths x 2 themes; axe on every page in both themes). Dogfooding axe found real problems in Browzly's own UI (light-theme contrast of the success/warning colours and sidebar labels, an account link whose accessible name did not contain its visible text); all fixed.
- Deploy prep (docs/deployment.md): backend Dockerfile (Playwright image 1.65.2, non-root, healthcheck), .dockerignore, frontend/vercel.json (SPA rewrite, security headers, CSP with the theme script allowed by hash and a test that keeps the hash in step), GitHub Actions CI (lint, tests, build, audit), updated env templates, removed the empty infrastructure folder.
- Final regression: backend lint clean and 216 tests pass (14 live tests skipped by default, run separately: 7 of 7 live Appwrite tests pass, cross-browser UI check passes); frontend lint clean, 151 tests pass, build OK; `npm audit` 0 vulnerabilities in both.

## Known limitations (Phase 12 and overall)
- The Dockerfile, vercel.json and CI workflow were written to the vendors' documented formats but not executed here (no Docker, no hosting account, no push to Actions yet). Expect small fixes on the first real deploy.
- Single backend process: the job queue, rate limits and inspector sessions are in memory; a restart drops running jobs; scaling out needs a shared queue, limiter and Socket.IO adapter.
- Only the local Playwright runner exists; no remote or paid provider is connected. WebKit is not Safari, Firefox is Playwright's build, no real devices.
- DNS rebinding is narrowed (resolve and re-check on every request) but there is no pinned resolver.
- The `ws` override in both package.json files can be removed once `socket.io-client` ships a patched dependency.
- Main bundle about 580 kB (168 kB compressed); Vite prints a size warning.
- Your actions before going live: delete the throwaway users browzly-e2e-a, -b, -c in Appwrite; disable unused Auth methods; add the Web platform hostnames; set CORS_ORIGINS and the CSP backend host.

## Phase 11 verification (2026-12-03)
- Built: report builder (from saved sessions and findings), PDF export (`POST /api/reports/pdf`, Playwright `page.pdf()`, no new dependency), JSON export, Reports page with preview, saved reports in Appwrite Storage (download, delete), "Create a report" link on the findings page; runner adapter registry (`GET /api/runners`, optional `runner` on jobs) with the free local Playwright adapter; Test runners card in Settings. Details: docs/reports-runners.md.
- Bugs found by live runs and fixed: PDF table columns broke words mid-word ("WARNING", "chromium") and counts were not right-aligned; the Reports page kept a stale empty session list after a new run (its query is now under the shared `history` key, with a regression test); the route returned raw render errors outside production (now a generic message, details only in the server log).
- Backend: lint clean, 174 tests pass (12 new: strict schema, HTML escaping, route auth/validation/lock/error hiding, real PDF render that is multi-page, runs no script and makes zero network requests, registry validation and measured availability, a second adapter through the jobs route, unknown and unavailable runners, SSRF checked first). Frontend: lint clean, 148 tests pass (11 new), build OK.
- Live API run (real JWT, real internet, 16 checks, all pass): runners need auth and list the local runner with real engine versions; unknown runner refused; a job through the local adapter ran a real page; PDF needs auth; invalid data, unknown keys, 501 findings and a 1.2 MB body refused; real PDFs (12 findings: 2 pages, 1.4 s; 500 findings: 31 pages, 1.6 s); hostile markup in every field still renders as text; one report at a time per user (429); another user is not blocked.
- Live UI run (Playwright, 26 checks, all pass): empty states with no placeholder, a real scan saved real findings, the findings page links to a report with the session preselected and the preview count equal to the saved findings, PDF and JSON downloads (JSON has no account data and carries real axe details), two copies stored and a saved PDF downloads back byte-identical, deleting a report removes its row and file, "keep a copy" off stores nothing, Settings runner card shows the three real engine versions, no horizontal overflow on Reports and Settings at 8 widths in both themes, deleting a session removes its reports and files, no console errors.

## Known limitations (Phase 11)
- Only the local Playwright runner exists. No remote or paid provider is connected (that needs your decision); the interface and a tested second adapter are in place. The browser UI does not offer a runner choice yet because there is only one.
- Reports are per session and built from saved findings, so they contain no screenshots or network logs (not stored) and no multi-session comparison. The PDF layout is fixed (A4); there is no branding option.
- PDF rendering shares the backend's Chromium: at most 2 at a time, one per user.
- The PDF was checked through its page count and the same HTML in print layout (no PDF rasteriser is installed here), not page by page as images.
- The Appwrite throwaway users browzly-e2e-a, -b and -c still exist; delete them in Auth, Users when done.

## Phase 10 verification (2026-12-03)
- Built: in-process job queue (create, list, result and cancel endpoints under /api/jobs), Socket.IO live updates with JWT-authenticated sockets, real per-engine/per-viewport progress from all three runners, queue positions, server-side cancellation; every test page now runs through jobs and shows a progress panel with Cancel. Details: docs/queue-realtime.md.
- Real bug found by the live runs and fixed: cancelling a many-viewport run left queued units starting afterwards and opening browser contexts that were never closed (backend memory grew to about 1.5 GB and the process eventually vanished). Runners now skip work once cancelled and close any context that finishes starting after the abort. Regression test asserts zero open contexts after a cancel (verified to fail without the fix: 8 leaked contexts). Memory after the same live run: about 300 MB.
- Backend: lint clean, 162 tests pass (15 new: queue order and limits, per-user lock, queued and running cancel, forced release, safe errors, result expiry, routes auth/validation/ownership, real sockets (auth, per-user rooms, connection cap), real-browser progress and cancel). Frontend: lint clean, 137 tests pass (9 new), build OK.
- Live API run (real JWT, real internet, 3 users, 25 checks, all pass, run twice): auth on REST and sockets, 3-engine audit with queued/running/completed events and per-engine progress, no events for other users, ownership 404s, 429 for a second job, cancel of a running 18-capture job in about 110 ms, immediate new job after cancel, 3 users on 2 slots (third waits as position 1 and later runs), SSRF refusals and redirect-to-private blocked inside a job, old synchronous endpoint still works.
- Live UI run (Playwright, 19 checks, all pass): live progress with real counts and engine names, result after progress, websocket opened, job API used, Cancel stops a running responsive run in about 90 ms with no partial results, real queue position shown while two other users hold both slots then the job runs and finishes, no horizontal overflow with the progress panel at 8 widths in both themes, runs still saved to History, no console errors.

## Known limitations (Phase 10)
- The queue lives in one backend process: a restart drops queued and running jobs. BullMQ/Redis is not used (no second worker to justify it); scaling out needs a shared queue, a Redis rate limiter and the Socket.IO Redis adapter.
- Reloading the page during a run loses the live view (the job still finishes server-side; findings are saved by the browser, so they are not saved). Results are kept in memory for 10 minutes, the latest 2 per user.
- The older synchronous endpoints keep their own per-user locks, separate from the job queue.
- The Appwrite throwaway users browzly-e2e-a, -b and -c still exist; delete them in Auth, Users when done.

## Phase 9 verification (2026-12-02)
- Built: axe-core accessibility scans and real-browser performance metrics (TTFB, FCP, LCP, CLS, TBT, resources, DOM) via `POST /api/audit/run`, Accessibility and Performance pages, findings saved to Appwrite. Details: docs/accessibility-performance.md.
- Bugs found by live runs and fixed: TBT was 0 in the test fixture (long task ran before FCP); WebKit reports TTFB 0, now treated as not measured; the Performance page overflowed horizontally below 768px with long request names.
- Backend: lint clean, 147 tests pass (13 new). Frontend: lint clean, 128 tests pass (9 new), build OK.
- Live API run (real JWT, real internet, 25 checks, all pass): auth required; SSRF, scheme and redirect-to-private refused; berkshirehathaway.com axe scan in 3 engines in 10.4 s, 5 rules failed, identical across engines; bbc.com performance in 3 engines in 13.2 s (Chromium TTFB 184, FCP 372, LCP 1164, CLS 0.023, TBT 459; Firefox/WebKit list CLS/TBT as unsupported); both checks in one call; a concurrent second audit gets 429; back-to-back sequential audits all succeed.
- Live UI run (Playwright, about 30 checks, all pass): validation, refused URLs, violations list, tabs, Deque links, affected elements, filters, findings persisted, performance metrics and honest Firefox gaps, no horizontal overflow at 8 widths x 2 themes, no console errors.

## Known limitations (Phase 9)
- Automated accessibility testing covers only part of WCAG; only the loaded state and same-origin iframes are scanned.
- Performance is single-load lab data; Firefox and WebKit lack CLS/TBT. Only the latest run is kept in the page; full metrics are not stored.
- Audits block the HTTP request until done (progress and cancellation come in Phase 10).

## Phase 8 verification (2026-12-02)
- Built: responsive runner (own context per viewport, device profiles, in-page layout probe), `/api/responsive`, pixel comparison (`/api/visual/compare`), Responsive Testing and Visual Comparison pages, baselines and saved comparisons in Appwrite Storage. Details: docs/responsive-visual.md.
- Real bug found by the live run and fixed: the `files` bucket had no create permission for signed-in users (Phase 3 schema), so every upload returned 401. The schema and `appwrite:setup` now set it and update an existing bucket (the setup was re-run against the live project).
- Backend: lint clean, 134 tests pass (21 new: pixel comparison identical/changed block/threshold/size mismatch/hostile headers, layout findings, real-browser responsive captures in Chromium, Firefox and WebKit against a fixture with a 900px element, tiny targets and text and no viewport meta, a clean responsive page, device profiles, per-viewport failure, private-target refusal, route auth/validation/limits). Frontend: lint clean, 119 tests pass (12 new), build OK.
- Live API run (real JWT, real internet, 24 checks, all pass): auth required; 8 device profiles; metadata, localhost and redirect-to-private URLs refused; berkshirehathaway.com in 3 engines x 3 viewports in 14.7 s with JPEG screenshots, measured layout, device note for Firefox; identical screenshots give 0 %; Chromium vs Firefox on example.com gives a measured 1.6 % with a region; threshold 0 is stricter; non-PNG gives 422; a large full-page PNG against a small one is accepted with size mismatch counted; a 60 MB body gets 413.
- Live UI run (Playwright, about 30 checks, all pass): validation and refused URLs, real screenshots, engine tabs, honest Firefox note, enlarge dialog, custom sizes, cross-browser diff with all three views and region highlight, comparison saved (3 files in Storage), baseline saved, re-test downloaded from Storage (0 % on a static page), saved comparison reloaded, baseline deleted with its files, no horizontal overflow on both pages at 8 widths x 2 themes, Storage empty after cleanup, no console errors.

## Known limitations (Phase 8)
- Cross-browser diffs are never zero for text-heavy pages (font rendering differs); dynamic content and lazy images differ between any two loads. No ignore-regions or masking yet.
- Comparison is synchronous CPU work on the API process (capped at 16 megapixels); a queue/worker comes with Phase 10. Responsive and comparison runs block the HTTP request until done (no progress events until Phase 10).
- Responsive screenshots are not stored; the layout probe inspects at most 4,000 elements and does not enter shadow DOM or iframes. Device profiles are emulation only.
- The Phase 5 throwaway Appwrite users (browzly-e2e-a/b) still exist; delete them in Auth, Users when done.
