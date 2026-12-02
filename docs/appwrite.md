# Appwrite setup and schema

Browzly uses Appwrite Cloud for authentication, data and file storage.

## One-time console setup

1. Create a project (any region). Note the **Project ID** and **API endpoint** (Settings).
2. Add a **Web platform** for each frontend hostname: `localhost` for development, your Vercel hostname for production. Appwrite rejects browser calls from unregistered hostnames.
3. Auth → Settings: keep **Email/Password** on.
4. Create a **server API key** with only these scopes: `databases.read/write`, `tables.read/write`, `columns.read/write`, `indexes.read/write`, `rows.read/write`, `buckets.read/write`, `files.read/write`.
5. Put the values in the env files (never commit them):

| File | Variable | Public? |
|---|---|---|
| `backend/.env` | `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID` | yes |
| `backend/.env` | `APPWRITE_API_KEY` | **secret, backend only** |
| `frontend/.env` | `VITE_APPWRITE_ENDPOINT`, `VITE_APPWRITE_PROJECT_ID`, `VITE_API_URL` | yes |

## Create the database and bucket

```
cd backend
npm run appwrite:setup
```

The script reconciles Appwrite with [`backend/src/appwrite/schema.js`](../backend/src/appwrite/schema.js). It checks for each database, table, column, index and bucket before creating it, waits for columns/indexes to become available, and is safe to run repeatedly (a second run creates nothing). To change the schema, edit `schema.js` and re-run; it adds missing columns and indexes. It never deletes or alters existing ones.

## Data model (database `browzly`)

Every table has `userId` and **row security enabled**. Table-level permission is only `create` for signed-in users; each row carries `read/update/delete` for its owner alone, so no user can see another user's rows.

| Table | Purpose |
|---|---|
| `profiles` | display name, avatar (row id = user id) |
| `settings` | theme, default browsers/viewport, preferences (row id = user id) |
| `projects` | name, description, status (active/archived); fulltext index on name |
| `websites` | URLs belonging to a project |
| `browser_configs` | saved browser/device configurations |
| `test_sessions` | one test run: URL, status, browsers, categories, config, summary, actual environment, timing |
| `diagnostics` | findings (javascript/network/css/accessibility/performance) with severity |
| `css_snippets` | saved CSS experiments |
| `screenshots` | screenshot metadata; the image lives in Storage (`fileId`) |
| `comparisons` | visual-diff results between two screenshots |
| `reports` | generated PDF/JSON report metadata (`fileId`) |

Large JSON-like values (config, summary, environment, details) are stored as JSON strings in text columns.

## Storage

One bucket, `files` (png/jpg/jpeg/webp/pdf/json, max 25 MB, file security on; the only bucket-level permission is `create` for signed-in users, and read/update/delete are granted per file to the uploader, so each file is readable only by its owner). The Appwrite **free plan allows a single bucket**, so screenshots, diff images and reports share it; the `screenshots` and `reports` tables record what each file is.

## Who does what

- **Frontend** (Appwrite web SDK, user session): sign-up/in/out, password recovery, profile and settings rows, and later the user's projects and history.
- **Backend** (user JWT): every `/api/*` request except `/api/health` must carry `Authorization: Bearer <JWT>` created by `account.createJWT()`. The backend asks Appwrite who the token belongs to (cached for 60 s) and never needs the API key for this.
- **Backend** (API key): used only by `appwrite:setup` today and, in later phases, to write test results/screenshots on a user's behalf with that user's owner-only permissions.

## Sessions

Appwrite manages the session. The app restores it on load (`account.get()`), signs out via `deleteSession`, offers "Sign out everywhere", and treats a rejected token (401 from Appwrite or the backend) as session expiry: the user is returned to the login page with a notice.

## Password recovery

Recovery emails are sent by Appwrite and link to `<frontend origin>/reset-password?userId=…&secret=…`. The hostname must be a registered platform. Forgot-password always shows the same confirmation so it cannot be used to discover which emails are registered.

## Live verification

`RUN_E2E=1 npm test -- tests/e2e` (in `backend/`) runs against the real project with two throwaway users (credentials generated on first run and kept in the git-ignored `backend/.env.e2e`). It checks JWT verification (valid, missing, malformed, tampered) and that user B cannot read, list, update or delete user A's row. These test users remain in your project; delete them in the Appwrite console (Auth → Users) if you want.
