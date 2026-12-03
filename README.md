# Browzly

A cross-browser, cross-device website testing and debugging platform. Enter a URL and Browzly runs it in real browser engines (Playwright Chromium, Firefox, WebKit) and reports what actually happened: console errors, failed requests, layout and accessibility findings, screenshots and more.

> **Status:** work in progress, built in phases. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for what works today. Playwright WebKit on Windows is **not** real Safari, and local engines are not real iOS/Android devices.

## Stack

- **Frontend:** React 19, Vite, Tailwind CSS 3, React Router, TanStack Query, Zustand, react-hook-form + zod, Appwrite web SDK
- **Backend:** Node.js, Express 5, Playwright, node-appwrite, Socket.IO, pino, Helmet, rate-limiter-flexible
- **Platform:** Appwrite Cloud (auth, database, storage). Hosting target: Vercel (frontend) + Render (backend), both free tier.

## Getting started

Requires Node 20+.

```
git clone https://github.com/VikashS8541/Browzly.git
cd Browzly

cd backend  && npm install && npx playwright install chromium firefox webkit
cd ../frontend && npm install
```

Configure Appwrite (see [docs/appwrite.md](docs/appwrite.md)), then:

```
cp backend/.env.example  backend/.env     # fill in Appwrite values and API key
cp frontend/.env.example frontend/.env    # fill in endpoint + project id
cd backend && npm run appwrite:setup      # creates tables + bucket (idempotent)
```

## Development

| Where | Command | What |
|---|---|---|
| backend | `npm run dev` | API on http://localhost:4000 |
| frontend | `npm run dev` | App on http://localhost:5173 |
| both | `npm run lint` / `npm test` | lint / unit tests |
| frontend | `npm run build` | production build |
| backend | `RUN_E2E=1 npm test -- tests/e2e` | live Appwrite integration test |

## Docs

- [Appwrite setup, schema and permissions](docs/appwrite.md)
- [Troubleshooting](TROUBLESHOOTING.md)
- [Changelog](CHANGELOG.md)

Secrets live only in `backend/.env` (git-ignored). The frontend `.env` holds public values only.

## Deployment, security and QA (Phase 12)

How to deploy the frontend and backend: [docs/deployment.md](docs/deployment.md). Security review, residual risks and the dependency audit: [docs/security.md](docs/security.md). How to run every check, including the cross-browser UI check: [docs/qa.md](docs/qa.md).

## Reports and runners (Phase 11)

Export a saved test run's findings as a PDF or JSON report, keep copies in your account, and see which test runners are available. See [docs/reports-runners.md](docs/reports-runners.md).

## Job queue and live progress (Phase 10)

Tests are queued on the server, report real progress over Socket.IO and can be cancelled. See [docs/queue-realtime.md](docs/queue-realtime.md).

## Accessibility and performance (Phase 9)

Scan a page with axe-core and measure real browser performance metrics in each engine. See [docs/accessibility-performance.md](docs/accessibility-performance.md).

## Responsive testing and visual comparison (Phase 8)

Load a page at many viewports and device profiles and measure layout problems, or compare screenshots pixel by pixel across browsers and against saved baselines. See [docs/responsive-visual.md](docs/responsive-visual.md).

## Diagnostics (Phase 7)

JavaScript errors, console output, promise rejections and a full network log from real runs, with saved findings per session. See [docs/diagnostics.md](docs/diagnostics.md).

## Browser testing (Phase 5)

The backend runs real Playwright sessions (Chromium, Firefox, WebKit) and blocks local/private targets. See [docs/browser-automation.md](docs/browser-automation.md). To test an app on your own machine, set `ALLOW_PRIVATE_TARGETS=true` in `backend/.env` (development only; ignored in production).
