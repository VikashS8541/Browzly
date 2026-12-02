const GROUPS = [
  ['Layout', /^(display|position|top|right|bottom|left|float|clear|z-index|overflow|visibility|box-sizing|width|height|min-|max-|aspect-ratio|inset)/],
  ['Flex and grid', /^(flex|grid|align-|justify-|place-|order|gap|row-gap|column-gap)/],
  ['Spacing', /^(margin|padding)/],
  ['Typography', /^(font|line-height|letter-spacing|word-|text-|white-space|color$|direction|writing-mode|list-style|vertical-align)/],
  ['Background and border', /^(background|border|outline|box-shadow|opacity|filter|backdrop|mix-blend|border-radius)/],
  ['Transform and motion', /^(transform|transition|animation|will-change|perspective|translate|rotate|scale)/],
]

/** Group computed style properties for display; properties matching `filter` (substring, case-insensitive) only. */
export function groupComputed(computed, filter = '') {
  const q = filter.trim().toLowerCase()
  const out = new Map(GROUPS.map(([name]) => [name, []]))
  out.set('Other', [])
  for (const [prop, value] of Object.entries(computed ?? {})) {
    if (q && !prop.includes(q) && !String(value).toLowerCase().includes(q)) continue
    const group = GROUPS.find(([, re]) => re.test(prop))?.[0] ?? 'Other'
    out.get(group).push([prop, value])
  }
  return [...out.entries()].filter(([, rows]) => rows.length).map(([name, rows]) => ({ name, rows }))
}

/** Box model sides are [top, right, bottom, left]; shorthand them for display. */
export const px = (n) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '-')
