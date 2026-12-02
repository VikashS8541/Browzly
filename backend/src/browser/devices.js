const { devices } = require('playwright')

/**
 * Curated emulation profiles built from Playwright's own device descriptors. They apply viewport, pixel ratio,
 * touch, mobile mode and the user agent string to a desktop engine. They are NOT the real devices.
 */
const PROFILE_KEYS = [
  ['iphone-se', 'iPhone SE', 'phone'],
  ['iphone-13', 'iPhone 13', 'phone'],
  ['iphone-15-pro-max', 'iPhone 15 Pro Max', 'phone'],
  ['pixel-7', 'Pixel 7', 'phone'],
  ['galaxy-s9-plus', 'Galaxy S9+', 'phone'],
  ['ipad-mini', 'iPad Mini', 'tablet'],
  ['ipad-pro-11', 'iPad Pro 11', 'tablet'],
  ['galaxy-tab-s4', 'Galaxy Tab S4', 'tablet'],
]

const PROFILES = PROFILE_KEYS.filter(([, key]) => devices[key]).map(([id, key, kind]) => {
  const d = devices[key]
  return {
    id,
    label: key,
    kind,
    width: d.viewport.width,
    height: d.viewport.height,
    deviceScaleFactor: d.deviceScaleFactor,
    isMobile: d.isMobile,
    hasTouch: d.hasTouch,
    userAgent: d.userAgent,
  }
})

const byId = new Map(PROFILES.map((p) => [p.id, p]))
const getProfile = (id) => byId.get(id) || null

// The user agent string is long and only used server-side.
const publicProfile = ({ userAgent: _ua, ...rest }) => rest

module.exports = { PROFILES, getProfile, publicProfile }
