# Security review (Phase 12)

Scope: the whole application as of Phase 12. This is a review by the developer of the code, with tests; it is not an independent penetration test.

## Controls and how each is checked

| Area | Control | Evidence |
| --- | --- | --- |
| Authentication | Every `/api` route except `/api/health` needs a valid Appwrite JWT (`requireAuth`); Socket.IO checks the JWT in the handshake | `tests/security.test.js`: 19 route and method combinations, each 401 without a token, with a bad token and with a non-Bearer scheme; a static check that `app.js` mounts every router behind `requireAuth` and that no router file is left unmounted |
| Authorisation | Appwrite rows and files are owner-only (document and file security); jobs, inspector sessions and results are per user (other users get 404) | `tests/e2e/appwrite-auth.e2e.test.js` against the live Appwrite project (7 tests, pass); `tests/jobs.test.js`, `tests/inspector.test.js` |
| SSRF | Every URL is validated (scheme, credentials, literal and resolved IPs, private/loopback/link-local/metadata ranges) and every browser request, redirect hop and WebSocket is re-checked | `tests/ssrf-matrix.test.js`: 22 hostile URLs (decimal/hex/octal loopback, IPv6 and IPv4-mapped, metadata address, `file:`, `data:`, `javascript:`, userinfo tricks) against all 8 URL entry points; none reached a runner. `tests/urlGuard.test.js`, real-browser redirect tests from Phase 5 |
| Production switch | `NODE_ENV=production` ignores `ALLOW_PRIVATE_TARGETS`, hides internal error text, sends HSTS, trusts one proxy hop | `tests/security.test.js` starts the app in a child process with `NODE_ENV=production` and `ALLOW_PRIVATE_TARGETS=true`: loopback targets are still refused on sessions, validate-url and the inspector |
| Headers and CORS | helmet defaults, no `x-powered-by`, CORS only for `CORS_ORIGINS` | `tests/security.test.js` (test and production mode, including a pre-flight from an unknown origin) |
| Input limits | zod schemas on every body, 1 MB JSON limit (50 MB only on `/api/visual` and only after login), pixel and region limits, report limit of 500 findings | `tests/security.test.js` (413 over 1 MB, 401 before the large parser for anonymous callers), per-route tests |
| Abuse limits | Per-IP limiter on all of `/api`, per-user limits and one active job per user, bounded queue, bounded inspector sessions, at most 5 sockets per user | Phase 5 to 11 tests |
| Secrets | API key only in `backend/.env` (git-ignored). Frontend only has public ids | Git history scanned for key patterns and for the real key value; built bundle scanned; no tracked `.env` files (re-run before the Phase 12 commit) |
| Output encoding | React escapes UI text; the PDF HTML escapes every field, runs with JavaScript off and network blocked | `tests/reports.test.js` |
| Frontend policy | `frontend/vercel.json`: CSP (own scripts plus one hashed inline theme script, Appwrite and your API for connections, no framing), `nosniff`, referrer and permissions policies, HSTS | `src/test/deployConfig.test.js` checks the hash matches `index.html` |

## Dependency audit (2026-12-03)

- `npm audit` (all dependencies): backend 0 vulnerabilities, frontend 0 vulnerabilities.
- Found and fixed: `ws` 8.21.3 (denial of service by memory exhaustion, GHSA-37g9-w4hg-h9qr) reached the frontend through `socket.io-client`. Fixed with an `overrides` entry pinning `ws` to `^8.23.1` in both packages. The suggested `npm audit fix --force` would have downgraded `socket.io-client` to 4.2.0 and was not used. Re-check after upgrading `socket.io-client`; the override can then be removed.
- Removed unused packages: `bullmq`, `ioredis` (backend) and `@monaco-editor/react` (frontend), plus the unused `REDIS_URL` setting. Fewer packages, no CDN-loaded editor, so the CSP needs no third-party script source.
- CI runs `npm audit --omit=dev --audit-level=high` for both packages.

## Found and fixed during the review

1. Accessibility of Browzly's own UI (found by running Browzly's own axe method on it, in Chromium, both themes, every page): the green "Backend online" badge and the warning colour had too little contrast in the light theme, the sidebar group labels were too faint, and the account link's accessible name did not contain its visible text. All fixed; the check now passes on every page in both themes.
2. The frontend's high-severity `ws` audit finding (above).
3. A CSP written for the frontend would have blocked the inline pre-paint theme script (which prevents a wrong-theme flash). The policy allows exactly that script by hash and a test fails if the script changes without the hash being updated.

## Residual risks (known, accepted or needing your action)

- **Single process.** Queue, rate limits and inspector sessions are in memory. Run one backend instance (see `docs/deployment.md`).
- **Browsers on the host.** The target page's JavaScript runs in a real browser on your server. SSRF checks stop navigation to internal addresses, but a browser exploit is outside what the application can prevent: run the backend in the provided container as the unprivileged user, keep Playwright updated, and keep the container off internal networks where you can.
- **DNS rebinding.** Hostnames are resolved and checked, and every browser request is re-checked, which narrows the window; a pinned-resolver setup is not implemented.
- **Throwaway test users** `browzly-e2e-a`, `-b`, `-c` exist in Appwrite (the API key deliberately lacks `users.write`). Delete them in the console before going live.
- **Unused Appwrite sign-in methods** should be disabled in the console.
- **Dockerfile, `vercel.json` and CI workflow were not run** here (no Docker, no hosting account, nothing pushed to Actions).
- **Not independently audited.** For a public launch consider an external review.
