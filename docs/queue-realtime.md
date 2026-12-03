# Job queue, live progress and cancellation (Phase 10)

Browser Testing, Responsive Testing, Accessibility, Performance, JavaScript/Network diagnostics and Visual Comparison all run their
tests as **jobs**. A job is queued on the server, reports real progress over Socket.IO, can be cancelled, and returns the same
result object the old synchronous endpoints returned.

## REST API (all require `Authorization: Bearer <Appwrite JWT>`)

| Method and path | Purpose |
|---|---|
| `POST /api/jobs` | `{ type: 'run' \| 'responsive' \| 'audit', params }`. `params` is validated with the same schema as the matching synchronous endpoint (`/api/sessions/run`, `/api/responsive/run`, `/api/audit/run`). Returns `202 { job }`. |
| `GET /api/jobs` | The caller's recent jobs and queue stats. |
| `GET /api/jobs/:id` | One job (status, progress, queue position, error). |
| `GET /api/jobs/:id/result` | The result. `409` while queued or running, or if the job failed or was cancelled; `410` once expired. |
| `POST /api/jobs/:id/cancel` | Cancel a queued or running job. Safe to call twice. |

A job is `{ id, type, url, status, progress: { done, total, message }, position, error, createdAt, startedAt, finishedAt, hasResult }`
with status `queued`, `running`, `completed`, `failed` or `cancelled`. Internal fields (owner, result) are never part of it.
The old synchronous endpoints still work and are unchanged.

Validation order for `POST /api/jobs`: job type, zod schema, type-specific checks (unique viewport ids, known device profile),
SSRF check on the URL (`422`), per-user rate limit (12 per minute), then queueing. Every request the page makes later is still
re-validated by the guarded browser context, including redirects.

## Queue rules

- At most `MAX_CONCURRENT_BROWSERS` jobs run at once (default 2). Others wait in FIFO order; `position` is the place in line.
- At most `JOB_QUEUE_MAX` jobs wait (default 10); beyond that `503 queue_full`.
- One queued-or-running job per user (`429 job_active`), so one user cannot fill the queue.
- Inside a job, the existing shared browser limiter still bounds how many pages load at once.
- Jobs are owned by their creator; anyone else gets `404` for read, result and cancel.
- Results are held in memory only: the latest 2 per user, for 10 minutes. After that `GET /result` returns `410`. History keeps the findings.

## Socket.IO

- Endpoint: the API origin (`/socket.io`). The handshake must carry `auth.token`, an Appwrite JWT, verified exactly like REST. No token or a bad one gives `unauthorized`.
- A socket joins only its own `user:<id>` room and receives one event, `job:update`, carrying the public job view (no result data, so messages stay small). It has no handlers for client messages.
- At most 5 sockets per user (`too_many_connections`), message buffer capped at 10 kB, and every socket is closed after one hour so an expired token cannot keep a connection forever. The client reconnects with a fresh token.
- If the socket is down the browser polls `GET /api/jobs/:id` every 2.5 s, and it re-fetches the job on every reconnect, so a dropped connection never leaves the page waiting.

## Progress

Each runner reports real units of work: one per engine for runs and audits, one per engine and viewport for responsive runs. The message
names the engine and viewport currently being processed ("Auditing in Firefox", "Chromium at Tablet 768"). The bar shows `done of total`, not a time estimate.
While waiting, the page shows `Queued · position N`.

## Cancellation

Cancelling a queued job removes it without ever starting it. Cancelling a running job aborts its signal: open pages are closed, work that has not started is skipped,
and a context that was still starting when the abort arrived is closed as soon as it exists. A cancelled job reports `cancelled`, has no result and frees the
user at once. If a runner does not stop within 10 s the job is released anyway.

A live test found a leak here before release: units still waiting in a responsive run kept starting after a cancel and opened browser contexts that nobody closed (memory
grew to about 1.5 GB and the server eventually vanished). The runners now check for cancellation before starting and after the browser starts, and `jobs.test.js` asserts that
no browser contexts remain after a cancel.

## Configuration

`JOB_QUEUE_MAX` (default 10, 0 to 100) sets the waiting-queue length. `MAX_CONCURRENT_BROWSERS` sets how many jobs run at once.

## Limits and honest notes

- The queue is in memory in one process. Restarting the backend drops queued and running jobs and the client sees a failure. BullMQ and Redis are deliberately not used (the packages were removed in Phase 12): with browsers on the same machine a Redis queue would add moving parts without a second worker to benefit. Running several backend instances would need one (shared queue and a Redis-backed rate limiter and Socket.IO adapter).
- Reloading the page during a run loses the live view of that job (it finishes on the server, and its findings are not saved because saving happens in the browser).
- The per-user rate limits and per-route "active" locks of the old synchronous endpoints are separate from the job queue; a user could run one of each at the same time, still bounded by the shared browser limiter.
- Job results can contain large screenshots; that is why only the latest two per user are kept.
