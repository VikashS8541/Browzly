# Deployment

Browzly has two parts that deploy separately: the **frontend** (static files) and the **backend** (Node plus real browsers). Appwrite Cloud stays where it is.

> Honesty note: the Dockerfile, `vercel.json` and the CI workflow were written in Phase 12 but **not run** on this machine (no Docker here, nothing connected to a host or to GitHub Actions). They follow the vendors' documented formats; expect to fix small things on the first real deploy. Nothing here needs a paid service you have not chosen yourself.

## What you need

| Part | Needs | Notes |
| --- | --- | --- |
| Frontend | Any static host (Vercel, Netlify, Cloudflare Pages, nginx) | Must serve `index.html` for unknown paths (SPA). `frontend/vercel.json` does this and adds security headers. |
| Backend | A machine that runs Node 22 and Chromium, Firefox and WebKit | Use `backend/Dockerfile`. Allow about 1 GB of RAM per concurrent browser. Serverless platforms are not suitable (long-running browsers, WebSockets). |
| Appwrite | Your existing Cloud project | Run `npm run appwrite:setup` once (needs the server API key). |

## 1. Appwrite

1. In the Appwrite console open **Overview, Platforms** and add a **Web** platform for every hostname that serves the frontend (for example `app.example.com`). Without it, sign-in fails with a CORS error.
2. Under **Auth, Settings** disable the sign-in methods you do not use.
3. Delete the throwaway test users `browzly-e2e-a`, `-b`, `-c` in **Auth, Users**.
4. Create a server API key with only the scopes `npm run appwrite:setup` needs (databases, tables, columns, indexes, buckets, users.read for JWT checks). It goes only into the backend environment.

## 2. Backend

Environment (see `backend/.env.example`):

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` (hides error details, turns on HSTS and `trust proxy`, and ignores `ALLOW_PRIVATE_TARGETS`) |
| `PORT` | the port your host routes to (default 4000) |
| `CORS_ORIGINS` | the exact frontend origin(s), comma separated, for example `https://app.example.com` |
| `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY` | from your Appwrite project |
| `MAX_CONCURRENT_BROWSERS` | start at 2; raise only after watching memory |
| `JOB_QUEUE_MAX` | queued jobs allowed before new ones are refused (default 10) |
| `ALLOW_PRIVATE_TARGETS` | leave unset. It is ignored in production on purpose |

Build and run:

```
docker build -t browzly-backend ./backend
docker run -d --name browzly-backend --env-file backend/.env -p 4000:4000 --init --ipc=host browzly-backend
```

`--init` reaps zombie browser processes and `--ipc=host` stops Chromium from running out of shared memory (or set `--shm-size=1gb`).

Put a TLS-terminating reverse proxy in front (Caddy, nginx, a platform router). It must:
- forward the `Upgrade` and `Connection` headers so **WebSockets** (Socket.IO, path `/socket.io/`) work,
- set `X-Forwarded-For` (the app trusts exactly one proxy hop in production, which is what the per-IP rate limit reads),
- allow request bodies up to 50 MB on `/api/visual` only if you want image comparison.

Check it: `GET /api/health` returns 200 without a login.

### Limits you should know
- The job queue and rate limits live in memory in one process. Run **one** backend instance. A restart drops queued and running jobs. Running several instances would need a shared queue, a shared rate limiter and the Socket.IO Redis adapter (not built).
- Blocking requests to private networks is done by the application. Also run the container without access to your internal networks or cloud metadata address where your host allows it (defence in depth).

## 3. Frontend

Build variables (set at build time, they end up in the public bundle, so never put secrets here):

| Variable | Value |
| --- | --- |
| `VITE_APPWRITE_ENDPOINT` | Appwrite endpoint, for example `https://cloud.appwrite.io/v1` |
| `VITE_APPWRITE_PROJECT_ID` | project id |
| `VITE_API_URL` | public URL of the backend, for example `https://api.example.com` |

On Vercel: root directory `frontend`, framework Vite, set the three variables. Before the first deploy edit `frontend/vercel.json` and replace `YOUR-BACKEND-HOST` in the Content-Security-Policy `connect-src` with your backend host (without the scheme), for example `api.example.com`. If your Appwrite region uses another hostname, add it as well. Other hosts: translate the headers in `vercel.json` into that host's format.

The CSP does not allow third-party scripts. The app loads no CDN assets (the unused Monaco editor package was removed in Phase 12).

## 4. After deploying

1. Open the app, register, sign in, run a test on a public site.
2. Watch the live progress panel: it uses the WebSocket; if it only ever polls, the proxy is not forwarding upgrades.
3. In the browser console there should be no CSP violations. If the console shows one, add only that exact origin to the policy.
4. Check `docs/security.md` and delete the test users.
