# QA (Phase 12)

## What runs where

| Check | Command | Needs |
| --- | --- | --- |
| Backend lint | `cd backend && npm run lint` | nothing |
| Backend unit and route tests | `cd backend && npm test` | nothing external (real browsers only for local fixtures) |
| Frontend lint, tests, build | `cd frontend && npm run lint && npm test && npm run build` | nothing |
| Live Appwrite integration (auth, owner-only rows) | `cd backend && RUN_E2E=1 npm test -- tests/e2e/appwrite-auth` | real Appwrite project, `backend/.env.e2e` (git-ignored, created on first run) |
| Cross-browser UI check | `cd backend && RUN_E2E=1 npm test -- tests/e2e/ui-crossbrowser` | backend on :4000, frontend dev server on :5173, the test user above. Set `UI_BASE` for another address |

The same workflow for lint, tests, build and the dependency audit is in `.github/workflows/ci.yml` (not yet run on GitHub).

## The cross-browser UI check

For each of Chromium, Firefox and WebKit it signs in and then:
1. visits all 14 pages plus the 404 page: each has a main landmark, is not blank, and produces no console or page errors;
2. resizes to 1920, 1366, 1024, 768, 430, 390, 375 and 320 px in the dark and the light theme and fails on any horizontal scroll.

In Chromium it also runs axe-core (Browzly's own accessibility method) on every page in both themes and fails on any serious or critical violation. Axe finds roughly a third of accessibility problems automatically; it does not replace testing with a screen reader and keyboard.

## Results (2026-12-03)

- Backend: lint clean; 216 tests pass, 14 skipped (the live ones, which are run separately).
- Frontend: lint clean; 151 tests pass; production build succeeds.
- Live Appwrite integration: 7 of 7 pass.
- Cross-browser UI check: overflow and console checks pass in Chromium, Firefox and WebKit; axe passes in both themes after the fixes listed in `docs/security.md`.
- Earlier phases keep their own live API and UI runs (see `PROJECT_STATUS.md`).

## Known QA limits

- WebKit here is Playwright's WebKit build, not Safari; Firefox is Playwright's Firefox, not the desktop release. No real phones were tested.
- The main JavaScript chunk is about 580 kB (about 168 kB compressed) and one lazy chart chunk is about 418 kB; Vite prints its size warning. Pages load route by route, so this was left as is.
- Visual quality was judged by screenshots at several sizes in earlier phases, not by a pixel-baseline of Browzly itself.
- The Docker image was not built and the CI workflow was not executed.
