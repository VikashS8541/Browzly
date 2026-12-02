# Changelog

## Unreleased

### Phase 2 — Design system and application shell (2026-12-02)
- Added: glass design system with tokenised light/dark themes (CSS variable RGB channels wired into Tailwind v3), persisted theme with pre-paint script (no wrong-theme flash), OS preference on first visit.
- Added: responsive app shell — collapsible desktop rail sidebar, mobile/tablet drawer (focus moves in, Escape closes, scroll lock, focus restored), skip link, sticky header with live backend status.
- Added: UI primitives (Button, Card, Badge, Input, Skeleton, Spinner, StatCard, PageHeader), feedback components (EmptyState, ErrorState, ErrorBoundary, PageLoader), Browzly logo/favicon.
- Added: Dashboard (URL quick-start with zod validation, empty-state metrics — no fake numbers), honest "planned" pages for the other 12 sections, 404 page, dev-only `/dev/ui` gallery.
- Added: 12 frontend tests (routing, theme persistence, form validation, backend status, empty/error states).
- Dependencies: removed `@vitejs/devtools*`, `@types/react*`; added dev-only `jsdom`, `@testing-library/user-event`.

### Phase 1 — Foundation (2026-12-02)
- Backend skeleton (Express 5, Helmet, CORS, pino, zod env validation, `/api/health`), env templates, Playwright browsers installed.
