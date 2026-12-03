# Reports and runner adapters (Phase 11)

## Reports

A report is built from a **saved test session** and its **saved findings** (Test history). It is shown on the Reports page, can be downloaded as PDF or JSON,
and a copy can be kept in Appwrite Storage.

What a report contains: the run (URL, status, start and finish, browsers, checks, viewport, the machine it ran on), a summary (findings by severity,
category and browser), the findings (most severe first, at most 500; if more exist the report says so), and "Notes and limits".

What it does not contain, and says so: screenshots and the full network log (Browzly does not store them), and anything that was not recorded.
Notes are added only when relevant: WebKit is not Safari, Chromium is the Playwright build, automated accessibility checks do not prove accessibility,
performance numbers are single-load lab data. A report never contains account data (user id, email, permissions): the JSON export is the same object that is sent to the PDF renderer, and it is built from run data only.

### Pages and flows

- **Reports page:** choose a saved session (or arrive from "Create a report" on a session's findings page), see a preview computed from the real saved findings,
  then **Download PDF** or **Download JSON**. "Keep a copy under Saved reports" is on by default; a failed copy never blocks the download.
- **Saved reports:** download again (fetched from Storage with the user's JWT), or delete (confirmation; the stored file and the row are removed).
- Deleting a test session or a project also deletes that session's reports and their files (this already existed in `deleteSessionData` and is verified live).
- Data model: the `reports` table (`sessionId`, `title`, `format`, `fileId`, owner-only) and the existing `files` bucket (PDF and JSON are allowed extensions, owner-only permissions).

### PDF API

`POST /api/reports/pdf` (signed-in users only), body = the report object. Response: `application/pdf`, `Content-Disposition: attachment`, `Cache-Control: no-store`.

- The body is validated with a strict zod schema: unknown keys are refused, every string is length-limited, at most 500 findings, severities and categories are enums. Invalid data gives `400`; bodies over 1 MB give `413`.
- Every value is HTML-escaped when the page is built, the page carries a `default-src 'none'` content security policy, JavaScript is disabled in the rendering context and every network request is aborted. A report therefore cannot run script or contact any host (a test serves a local server and asserts it receives zero requests).
- Rendering uses Playwright Chromium's own `page.pdf()`: no new dependency and no paid service.
- Limits: 8 reports per minute per user, one report at a time per user (`429`), at most 2 renders at once with a short wait queue (`503` when it is full). Render errors are logged on the server and the client only sees "The report could not be generated".
- Measured on the dev machine: a 12-finding report in about 1.4 s, a 500-finding report (31 pages) in about 1.6 s.

## Runner adapters

A runner adapter is where a test actually executes. The registry (`backend/src/runners/registry.js`) holds the adapters, and every job goes through one.

Interface: `{ id, label, kind: 'local' | 'remote', description, available(), run(opts), responsive(opts), audit(opts) }`. The `opts` are the options the Playwright
runners already take, including an `AbortSignal` (cancellation) and `onProgress` (live progress). The registry validates adapters when it is built (lowercase id, all three job functions, no duplicates, the default must exist).

- **Local adapter (the only one shipped):** Chromium, Firefox and WebKit (Playwright builds) on the Browzly server. Free, no external service.
- `GET /api/runners` lists every adapter with measured availability (the local adapter really launches or reuses the engines and reports versions) and never fails because one adapter is broken.
- `POST /api/jobs` accepts an optional `runner` id (default `local`). An unknown id gives `400`, an adapter that reports itself unavailable gives `503 runner_unavailable`. The job view shows which runner executed it.
- Settings has a **Test runners** card that shows the runners, their availability, kind and engine versions.

### Adding a provider later

Implement the interface above and register it. A remote adapter must keep the SSRF guarantee: the target URL, every redirect and every subresource must be validated before the target is contacted
(locally by using `createGuardedContext`; for a remote service by enforcing the same rules there or refusing to run). It must honour cancellation and report progress. Credentials for a provider belong in `backend/.env`, never in the browser.

### What is not built, on purpose

- **No remote or paid provider is connected.** Only the interface and the free local runner exist; a test double proves that a second adapter works through the same path. A real cloud device farm would need an account and possibly payment, which needs your decision first.
- The browser UI does not yet let a user pick a runner, because there is only one. The API already accepts it.
- Reports do not include screenshots or network logs (they are not stored). Reports are per session; there is no multi-session comparison report.
- The PDF is A4 with a standard layout; there is no custom branding option.

## Tests and verification

Backend: strict schema and HTML escaping, route auth, validation and per-user lock, error hiding, a real PDF render (multi-page, no script, no network), registry validation and measured availability, adapters through the jobs route (default, chosen, unknown, unavailable, SSRF still checked first).
Frontend: report builder (sorting, counts, caps, honest notes, safe file names), the Reports page flows, a regression test for the stale session list, and the Settings runners card.
