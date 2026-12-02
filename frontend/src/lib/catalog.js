/**
 * What Browzly can honestly test locally. Labels state the real engine, never a branded browser
 * we cannot actually run. Chrome, Edge and Opera all use the Chromium engine family.
 */
export const ENGINES = [
  { id: 'chromium', label: 'Chromium', note: 'Engine behind Chrome, Edge and Opera' },
  { id: 'firefox', label: 'Firefox', note: 'Gecko engine' },
  { id: 'webkit', label: 'WebKit', note: 'Playwright WebKit, not real Safari' },
]

export const engineLabel = (id) => ENGINES.find((e) => e.id === id)?.label ?? id

export const VIEWPORT_GROUPS = [
  { label: 'Desktop', sizes: [[1920, 1080], [1680, 1050], [1440, 900], [1366, 768], [1280, 720]] },
  { label: 'Laptop', sizes: [[1536, 864], [1440, 900], [1366, 768]] },
  { label: 'Tablet', sizes: [[1024, 768], [820, 1180], [768, 1024]] },
  { label: 'Mobile', sizes: [[430, 932], [414, 896], [390, 844], [375, 812], [360, 800], [320, 568]] },
]

export const VIEWPORT_MIN = 200
export const VIEWPORT_MAX = 4000

export const SESSION_STATUSES = ['queued', 'running', 'completed', 'failed', 'cancelled']

export const STATUS_TONE = {
  queued: 'neutral',
  running: 'info',
  completed: 'success',
  failed: 'danger',
  cancelled: 'warning',
}
