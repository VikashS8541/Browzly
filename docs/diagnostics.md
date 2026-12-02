# JavaScript and network diagnostics (Phase 7)

Every test run now records what the real browser observed, per engine, and turns it into findings. Nothing is estimated or simulated.

## What is collected (`POST /api/sessions/run`)

Request additions: `observeMs` (0 to 10000, extra time to watch the page after load) and `screenshot` (default `true`; the diagnostics pages send `false`).

Each engine result gains `diagnostics`:

| Field | Content |
| --- | --- |
| `console` | `entries` (type, text, tMs, source location; max 300) and `counts` per type |
| `errors` | Uncaught exceptions (`pageerror`) with message, stack, time |
| `rejections` | Unhandled promise rejections, reported by an init script through a per-run secret marker (never shown in the console list) |
| `network` | `entries` (max 1000), `dropped`, `totals` |
| `issues` | Derived findings `{category, severity, title, count, details}` |

A network entry has: id, method, url, resource type, `isNavigation`, `startMs`, `durationMs`, status, mime type, size, request and response headers, `redirectTo`, a human-readable `error` (DNS lookup failed, connection refused, TLS certificate error, timed out…) and `blocked` (set when Browzly's SSRF guard refused it).

**Header redaction:** `cookie`, `set-cookie`, `authorization`, `proxy-authorization`, `x-api-key`, `x-auth-token` and CSRF/XSRF token headers are replaced with `[redacted]` on the server. Values are cut at 400 characters, at most 60 headers per message.

Diagnostics are built even when navigation fails, so a refused connection still yields evidence and a critical finding.

## How findings are derived (`backend/src/diagnostics/issues.js`)

- **JavaScript:** uncaught errors, unhandled rejections, `console.error` and `console.warn`. The browser's own "Failed to load resource" line is skipped because the network log already reports it.
- **Network:** failed requests, HTTP 4xx/5xx (a failing main document is `critical`), CORS/CSP console messages, mixed content (console message or an `http:` request from an `https:` page), requests Browzly blocked, slow responses (over 3 s) and large responses (over 1 MB).
- Identical findings merge with a count; results are ordered by severity and capped at 300.

## Pages

- **JavaScript diagnostics** (`/javascript`): per-engine summary, events grouped across engines with a count, first-seen time, stack traces, and a badge when a problem appears only in some engines. Filters: level, source, text.
- **Network inspector** (`/network`): engine tabs, totals, type chips, status filter, search, sortable table with waterfall (cards on mobile), and a details panel with headers, timing, redirect and failure reason.
- **Session findings** (`/history/:id`): the persisted findings for a saved run, filterable by category and severity. Test history rows link here.
- Both diagnostic pages share one run (`runStore`), so a run started on one page can be read on the other.

## Persistence and privacy

Findings (not the full network log) are saved to the `diagnostics` table after each run, owner-only, at most 200 per run (the toast says when some were dropped). Query strings are replaced with `?…` in saved titles and details, because they often carry tokens. The live view in your browser shows the unmasked URLs of your own run.

## Known limits

- The complete network log and console are shown but not stored; only findings are persisted.
- Caps: 1000 requests, 300 console entries per engine per run. Console messages are free text and may still contain sensitive content; masking only handles URLs.
- Response bodies are not captured. Timing is request start to finish as seen by the Browzly server, not your device or network.
- Accessibility and performance findings arrive in Phase 9; CSS findings use the same table.
