# Troubleshooting

## Appwrite

**"Appwrite is not configured" on the login page**
Set `VITE_APPWRITE_ENDPOINT` and `VITE_APPWRITE_PROJECT_ID` in `frontend/.env` and restart `npm run dev` (Vite reads env files only at startup).

**Browser console: `Invalid Origin` / CORS error calling Appwrite**
Add your frontend hostname as a **Web platform** in the Appwrite console (`localhost` for dev, your Vercel hostname for production).

**`npm run appwrite:setup` fails with "Appwrite is not configured"**
Fill `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_API_KEY` in `backend/.env`.

**Setup fails with 401 / `general_unauthorized_scope`**
The API key is missing a scope. Required: `databases`, `tables`, `columns`, `indexes`, `rows`, `buckets`, `files` (each read + write).

**Setup fails with 403 `additional_resource_not_allowed` (buckets)**
The Appwrite free plan allows a single bucket. Browzly uses one bucket (`files`) for that reason. If you created an extra bucket by hand, delete it.

**Password-reset email never arrives**
Check spam. The reset link must point at a hostname registered as a Web platform. Forgot-password intentionally shows the same message for unknown emails.

**"Too many attempts"**
Appwrite rate-limits sign-in and recovery. Wait about a minute.

**Signed out unexpectedly**
A 401 from Appwrite or the backend is treated as an expired session. Sign in again.

## Backend

**`/api/me` returns 401**
Requests need `Authorization: Bearer <jwt>` from `account.createJWT()` (15-minute lifetime). The frontend `apiFetch` adds this automatically.

**`/api/me` returns 503 "Authentication service not configured"**
`APPWRITE_ENDPOINT` / `APPWRITE_PROJECT_ID` are missing in `backend/.env`.

## Playwright

**Browsers missing**
`cd backend && npx playwright install chromium firefox webkit`

**Playwright WebKit is not Safari**
It is the WebKit engine, useful for catching WebKit-specific rendering, but it is not a real Safari or iOS environment.

## Storage

**Saving a baseline or comparison fails with 401 "No permissions provided for action 'create'"**
The `files` bucket is missing its `create` permission for signed-in users (buckets made before Phase 8). Run `cd backend && npm run appwrite:setup`; it repairs the bucket.

**A saved screenshot cannot be downloaded**
The app downloads files with your Appwrite JWT. If it says the screenshot no longer exists, the file was deleted in Appwrite; delete the baseline or comparison in Browzly to clean up its row.

## Deployment

**Sign-in works locally but fails on the deployed site with a CORS or "invalid origin" error**
Add the site's hostname as a Web platform in the Appwrite console (Overview, Platforms), and set `CORS_ORIGINS` on the backend to the exact frontend origin.

**The page is blank or the console shows "Refused to ..." (Content Security Policy)**
`frontend/vercel.json` still has the placeholder `YOUR-BACKEND-HOST`, or your Appwrite or API host is missing from `connect-src`. Add only the exact host named in the console message. If you edit the inline script in `index.html`, update its hash in the policy (the test `deployConfig.test.js` tells you).

**Live progress never shows, only slow polling**
The reverse proxy is not forwarding WebSocket upgrades for `/socket.io/`.

**Tests against private addresses are refused in production**
By design: `ALLOW_PRIVATE_TARGETS` is ignored when `NODE_ENV=production`.

**Chromium crashes or hangs in the container**
Run it with `--init --ipc=host` (or a larger `--shm-size`) and enough memory for `MAX_CONCURRENT_BROWSERS`.

**`npm audit` mentions `ws`**
Both package.json files pin `ws` with an `overrides` entry; do not use `npm audit fix --force` (it downgrades socket.io-client).
