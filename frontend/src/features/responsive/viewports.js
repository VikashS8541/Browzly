/** Selection helpers for the Responsive Testing page. Pure, so they are unit tested. */
export const MAX_VIEWPORTS = 8

export const PRESETS = [
  { id: 'p-1920', label: 'Desktop 1920', group: 'Desktop', width: 1920, height: 1080, rotatable: false },
  { id: 'p-1366', label: 'Laptop 1366', group: 'Desktop', width: 1366, height: 768, rotatable: false },
  { id: 'p-1024', label: 'Tablet 1024', group: 'Tablet', width: 1024, height: 768, rotatable: true },
  { id: 'p-768', label: 'Tablet 768', group: 'Tablet', width: 768, height: 1024, rotatable: true },
  { id: 'p-430', label: 'Phone 430', group: 'Phone', width: 430, height: 932, rotatable: true },
  { id: 'p-390', label: 'Phone 390', group: 'Phone', width: 390, height: 844, rotatable: true },
  { id: 'p-375', label: 'Phone 375', group: 'Phone', width: 375, height: 812, rotatable: true },
  { id: 'p-320', label: 'Phone 320', group: 'Phone', width: 320, height: 568, rotatable: true },
]

export const DEFAULT_SELECTION = ['p-1366', 'p-768', 'p-390']

/** Device profiles from the backend become selectable items (emulation, not the real device). */
export const profileItem = (p) => ({
  id: `d-${p.id}`, label: p.label, group: p.kind === 'tablet' ? 'Tablet devices' : 'Phone devices', width: p.width, height: p.height,
  profileId: p.id, rotatable: true, dsf: p.deviceScaleFactor,
})

export const customItem = (width, height) => ({ id: `c-${width}x${height}`, label: `Custom ${width} × ${height}`, group: 'Custom', width, height, rotatable: false })

export function validateCustom(width, height) {
  const w = Number(width)
  const h = Number(height)
  if (![w, h].every((n) => Number.isInteger(n) && n >= 200 && n <= 4000)) return 'Width and height must be whole numbers from 200 to 4000'
  return ''
}

/** Request viewports for the selected items. Landscape swaps width and height of rotatable items. */
export function buildViewports(items, landscape) {
  return items.map((it) => {
    const swap = landscape && it.rotatable
    const width = swap ? it.height : it.width
    const height = swap ? it.width : it.height
    const label = `${it.label}${swap ? ' (landscape)' : ''} · ${width}×${height}`
    return { id: swap ? `${it.id}-l` : it.id, label, width, height, ...(it.profileId ? { profileId: it.profileId } : {}) }
  })
}

/** Counts shown above the results for one engine. */
export function summarizeEngine(engineResult) {
  const vps = engineResult.viewports
  const failed = vps.filter((v) => !v.ok).length
  const overflow = vps.filter((v) => v.ok && v.layout.scrollWidth > v.layout.viewportWidth + 1).length
  const withIssues = vps.filter((v) => v.ok && v.issues.length > 0).length
  return { total: vps.length, failed, overflow, withIssues, clean: vps.length - failed - withIssues }
}

/** Findings for persistence: one pseudo-result per engine carrying every viewport's issues. */
export const toFindingResults = (results) =>
  results.map((r) => ({ engine: r.engine, diagnostics: { issues: r.viewports.flatMap((v) => v.issues ?? []) } }))
