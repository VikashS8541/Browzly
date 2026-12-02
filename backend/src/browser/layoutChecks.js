/* global getComputedStyle */
/**
 * Read-only layout probe that runs inside the page. It only measures; it never changes the page.
 * Everything reported is something the browser really laid out at that viewport.
 * (This function is serialised and executed in the page, so it must not reference anything outside itself.)
 */
function layoutProbe() {
  const vw = window.innerWidth
  const doc = document.documentElement
  const MAX_NODES = 4000
  const out = {
    viewportWidth: vw,
    viewportHeight: window.innerHeight,
    scrollWidth: doc.scrollWidth,
    scrollHeight: Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0),
    viewportMeta: null,
    overflow: [],
    smallTargets: { count: 0, sample: [] },
    smallText: { count: 0, sample: [] },
  }
  const meta = document.querySelector('meta[name="viewport"]')
  out.viewportMeta = meta ? String(meta.getAttribute('content') || '').slice(0, 200) : null

  const label = (el) => {
    let s = el.tagName.toLowerCase()
    if (el.id) s += '#' + String(el.id).slice(0, 40)
    else if (typeof el.className === 'string' && el.className.trim()) s += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.').slice(0, 60)
    return s
  }
  const visible = (cs, r) => cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0

  if (!document.body) return out
  const nodes = document.body.querySelectorAll('*')
  const limit = Math.min(nodes.length, MAX_NODES)

  if (out.scrollWidth > vw + 1) {
    const found = []
    for (let i = 0; i < limit; i += 1) {
      const el = nodes[i]
      const cs = getComputedStyle(el)
      if (cs.position === 'fixed') continue
      const r = el.getBoundingClientRect()
      if (!visible(cs, r) || r.right <= vw + 1) continue
      let clipped = false
      for (let p = el.parentElement; p && p !== document.body && p !== doc; p = p.parentElement) {
        const pcs = getComputedStyle(p)
        if (['hidden', 'clip', 'auto', 'scroll'].includes(pcs.overflowX) && p.getBoundingClientRect().right <= vw + 1) { clipped = true; break }
      }
      if (!clipped) found.push({ selector: label(el), right: Math.round(r.right), width: Math.round(r.width), over: Math.round(r.right - vw) })
    }
    found.sort((a, b) => b.over - a.over)
    out.overflow = found.slice(0, 8)
  }

  if (vw <= 900) {
    const targets = document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],summary')
    for (const el of targets) {
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      if (!visible(cs, r) || el.disabled) continue
      if (el.tagName === 'A' && cs.display === 'inline') continue // inline links in running text are exempt from the size rule
      if (r.width < 24 || r.height < 24) {
        out.smallTargets.count += 1
        if (out.smallTargets.sample.length < 8) out.smallTargets.sample.push({ selector: label(el), width: Math.round(r.width), height: Math.round(r.height) })
      }
    }
  }

  for (let i = 0; i < limit; i += 1) {
    const el = nodes[i]
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT') continue
    let own = false
    for (const c of el.childNodes) {
      if (c.nodeType === 3 && c.nodeValue.trim().length > 1) { own = true; break }
    }
    if (!own) continue
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (!visible(cs, r)) continue
    const size = parseFloat(cs.fontSize)
    if (size < 12) {
      out.smallText.count += 1
      if (out.smallText.sample.length < 5) out.smallText.sample.push({ selector: label(el), fontSize: Math.round(size * 10) / 10 })
    }
  }
  return out
}

/** Turn a probe into findings. `at` is a short viewport label such as "390 x 844". */
function deriveLayoutIssues(probe, at) {
  const issues = []
  if (probe.scrollWidth > probe.viewportWidth + 1) {
    issues.push({
      category: 'css', severity: 'error', count: 1,
      title: `Horizontal scroll at ${at}: page is ${probe.scrollWidth}px wide in a ${probe.viewportWidth}px viewport`,
      details: { kind: 'overflow', scrollWidth: probe.scrollWidth, viewportWidth: probe.viewportWidth, culprits: probe.overflow },
    })
  }
  if (probe.viewportWidth <= 900 && !probe.viewportMeta) {
    issues.push({
      category: 'css', severity: 'warning', count: 1,
      title: `No viewport meta tag (checked at ${at}): phones lay the page out at about 980px and scale it down`,
      details: { kind: 'viewport-meta' },
    })
  }
  if (probe.smallTargets.count) {
    issues.push({
      category: 'css', severity: 'warning', count: probe.smallTargets.count,
      title: `${probe.smallTargets.count} tap target${probe.smallTargets.count === 1 ? '' : 's'} smaller than 24 x 24 px at ${at}`,
      details: { kind: 'small-targets', sample: probe.smallTargets.sample },
    })
  }
  if (probe.smallText.count) {
    issues.push({
      category: 'css', severity: 'info', count: probe.smallText.count,
      title: `${probe.smallText.count} text element${probe.smallText.count === 1 ? '' : 's'} below 12px at ${at}`,
      details: { kind: 'small-text', sample: probe.smallText.sample },
    })
  }
  return issues
}

module.exports = { layoutProbe, deriveLayoutIssues }
