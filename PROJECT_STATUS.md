# Browzly — Project Status

_Last updated: 2026-12-02_

## Environment (audited)
- Node v24.16.0, npm 11.13.0, git 2.54, Windows 11
- Frontend: React 19.3, Vite 8.4, **Tailwind CSS 3.4 (PostCSS)**, Appwrite SDK 29.5
- Backend: Express 5.3, Playwright 1.65.2, node-appwrite 32.6, Socket.IO 4.8, BullMQ 6.7 / ioredis
- Playwright browsers: Chromium / Firefox / WebKit download started (see Phase 1 notes)

## Audit findings
1. **Tailwind v3 is installed, not v4.** `@tailwindcss/vite` is not installed. Staying on v3 (it works, has class-based dark mode via `tailwind.config.js`); no migration needed.
2. Frontend has only the Vite starter (`Hello world`). Backend had no source files; a skeleton (Express + Helmet + CORS + pino + env validation + `/api/health`) was added in Phase 1.
3. `socket.io`, `socket.io-client`, `bullmq`, `ioredis` were installed but not in the prompt's audit list. They are required (real-time + queue mode) — keep.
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
| @monaco-editor/react | FE | CSS Playground | Keep |
| react-resizable-panels | FE | Resizable inspector | Keep |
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
| bullmq, ioredis | BE | Optional queue mode (Phase 10) | Keep |
| nodemon | BE | Dev server | Keep |
| eslint, prettier, vitest, supertest | BE | Quality/tests | Keep |

Removal candidates (frontend only; none used by any feature):
```
cd frontend
npm uninstall @vitejs/devtools @vitejs/devtools-rolldown @vitejs/devtools-vite @types/react @types/react-dom
```
(Not yet executed — pending your OK because `vite.config.js` references `devtools`.)

## Roadmap
- [x] Phase 1 — Audit + foundation (in progress: docs, env templates, backend skeleton done; Playwright browser download running)
- [ ] Phase 2 — Design system + app shell (glass UI, light/dark, nav, states)
- [ ] Phase 3 — Appwrite + auth (**needs your Appwrite project details**)
- [ ] Phase 4 — Dashboard + projects
- [ ] Phase 5 — Browser automation + SSRF-safe URL validation
- [ ] Phase 6 — Live inspector + CSS playground
- [ ] Phase 7 — JS + network diagnostics
- [ ] Phase 8 — Responsive + visual regression
- [ ] Phase 9 — Accessibility + performance
- [ ] Phase 10 — Socket.IO progress, cancellation, queue
- [ ] Phase 11 — Reports, runner/provider adapters
- [ ] Phase 12 — QA, security review, deploy prep

## Known limitations (so far)
- Playwright WebKit on Windows is not real Safari; real iOS/Safari testing needs macOS/devices.
