/**
 * Declarative Appwrite schema for Browzly. The setup script reconciles Appwrite to this file
 * and is safe to re-run. Every row is owned by one user (`userId`) and protected by row-level
 * permissions, so table-level permissions only allow signed-in users to create rows.
 *
 * Column helpers: str = short string (varchar), text = long free text or a JSON string,
 * int, float, bool, dt = datetime, enm = enum. Pass `{ array: true }` for arrays.
 */
const str = (key, size, required = false, o = {}) => ({ type: 'varchar', key, size, required, ...o })
const text = (key, required = false, o = {}) => ({ type: 'text', key, required, ...o })
const int = (key, required = false, o = {}) => ({ type: 'integer', key, required, ...o })
const float = (key, required = false, o = {}) => ({ type: 'float', key, required, ...o })
const bool = (key, required = false, o = {}) => ({ type: 'boolean', key, required, ...o })
const dt = (key, required = false, o = {}) => ({ type: 'datetime', key, required, ...o })
const enm = (key, elements, required = false, o = {}) => ({ type: 'enum', key, elements, required, ...o })

const owner = str('userId', 36, true)
const idx = (key, columns, type = 'key') => ({ key, type, columns })

const DATABASE_ID = 'browzly'

const tables = [
  {
    id: 'profiles',
    name: 'Profiles',
    columns: [owner, str('displayName', 128), str('avatarFileId', 36)],
    indexes: [idx('uniq_user', ['userId'], 'unique')],
  },
  {
    id: 'settings',
    name: 'User settings',
    columns: [
      owner,
      enm('theme', ['light', 'dark', 'system'], false, { default: 'system' }),
      str('defaultBrowsers', 32, false, { array: true }),
      str('defaultViewport', 32),
      text('preferences'), // JSON string for forward-compatible options
    ],
    indexes: [idx('uniq_user', ['userId'], 'unique')],
  },
  {
    id: 'projects',
    name: 'Projects',
    columns: [
      owner,
      str('name', 120, true),
      str('description', 1000),
      enm('status', ['active', 'archived'], false, { default: 'active' }),
    ],
    indexes: [idx('by_user_status', ['userId', 'status']), idx('name_search', ['name'], 'fulltext')],
  },
  {
    id: 'websites',
    name: 'Project websites',
    columns: [owner, str('projectId', 36, true), str('url', 2048, true), str('label', 120)],
    indexes: [idx('by_project', ['projectId'])],
  },
  {
    id: 'browser_configs',
    name: 'Browser configurations',
    columns: [owner, str('projectId', 36), str('name', 120, true), text('config', true)],
    indexes: [idx('by_user', ['userId']), idx('by_project', ['projectId'])],
  },
  {
    id: 'test_sessions',
    name: 'Test sessions',
    columns: [
      owner,
      str('projectId', 36),
      str('url', 2048, true),
      enm('status', ['queued', 'running', 'completed', 'failed', 'cancelled'], true),
      str('browsers', 32, false, { array: true }),
      str('categories', 32, false, { array: true }),
      text('config'), // viewports, devices, options (JSON)
      text('summary'), // counts and severity breakdown (JSON)
      text('environment'), // actual engine/version/OS the run executed on (JSON)
      text('error'),
      dt('startedAt'),
      dt('finishedAt'),
    ],
    indexes: [
      idx('by_user_status', ['userId', 'status']),
      idx('by_project', ['projectId']),
      idx('by_user_started', ['userId', 'startedAt']),
    ],
  },
  {
    id: 'diagnostics',
    name: 'Diagnostics',
    columns: [
      owner,
      str('sessionId', 36, true),
      enm('category', ['javascript', 'network', 'css', 'accessibility', 'performance'], true),
      enm('severity', ['info', 'warning', 'error', 'critical'], true),
      str('browser', 32),
      str('title', 500, true),
      text('details'), // JSON: stack, source, request data, axe node, ...
      int('count', false, { default: 1 }),
    ],
    indexes: [idx('by_session_category', ['sessionId', 'category']), idx('by_user', ['userId'])],
  },
  {
    id: 'css_snippets',
    name: 'CSS snippets',
    columns: [
      owner,
      str('projectId', 36),
      str('name', 120, true),
      text('css', true),
      bool('enabled', false, { default: true }),
    ],
    indexes: [idx('by_user', ['userId']), idx('by_project', ['projectId'])],
  },
  {
    id: 'screenshots',
    name: 'Screenshots',
    columns: [
      owner,
      str('sessionId', 36, true),
      str('fileId', 36, true),
      str('browser', 32),
      str('device', 64),
      int('width'),
      int('height'),
      bool('fullPage', false, { default: false }),
      text('metadata'),
    ],
    indexes: [idx('by_session', ['sessionId']), idx('by_user', ['userId'])],
  },
  {
    id: 'comparisons',
    name: 'Visual comparisons',
    columns: [
      owner,
      str('baseScreenshotId', 36, true),
      str('headScreenshotId', 36, true),
      str('diffFileId', 36),
      float('diffPercent'),
      float('threshold'),
      text('regions'), // JSON: changed regions
    ],
    indexes: [idx('by_user', ['userId'])],
  },
  {
    id: 'reports',
    name: 'Reports',
    columns: [
      owner,
      str('sessionId', 36, true),
      str('title', 200, true),
      enm('format', ['pdf', 'json'], true),
      str('fileId', 36, true),
    ],
    indexes: [idx('by_session', ['sessionId']), idx('by_user', ['userId'])],
  },
]

// Appwrite Cloud free plan allows a single bucket, so screenshots, diff images and reports share one.
// The tables (screenshots.fileId, reports.fileId) record what each file is; every file is owner-only.
// Bucket permission: signed-in users can create files; read/update/delete are per-file (fileSecurity).
const buckets = [
  {
    id: 'files',
    name: 'Browzly files',
    maximumFileSize: 25 * 1024 * 1024,
    allowedFileExtensions: ['png', 'jpg', 'jpeg', 'webp', 'pdf', 'json'],
  },
]

module.exports = { DATABASE_ID, tables, buckets }
