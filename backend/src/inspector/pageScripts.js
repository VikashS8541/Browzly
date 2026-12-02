/* global document, window, getComputedStyle */
/**
 * Functions that run INSIDE the inspected page via page.evaluate. They only read the DOM (and, for injectCss, write
 * one <style> element). They are fixed code: no user-supplied JavaScript is ever evaluated.
 */

const SKIP_TAGS = ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META']

/** Compact DOM tree. Each node: { k: index among ALL element siblings (so paths stay stable), t, i, c, x, ch }. */
function readDomTree({ maxNodes, maxDepth }) {
  let count = 0
  let truncated = false
  const walk = (el, k, depth) => {
    count += 1
    const node = { k, t: el.tagName.toLowerCase() }
    if (el.id) node.i = el.id.slice(0, 60)
    const cls = typeof el.className === 'string' ? el.className.trim() : ''
    if (cls) node.c = cls.split(/\s+/).slice(0, 4).join(' ').slice(0, 80)
    const own = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .filter(Boolean)
      .join(' ')
    if (own) node.x = own.slice(0, 50)
    const kids = Array.from(el.children)
    if (depth >= maxDepth) {
      if (kids.length) {
        node.more = kids.length
        truncated = true
      }
      return node
    }
    const out = []
    for (let idx = 0; idx < kids.length; idx += 1) {
      const kid = kids[idx]
      if (SKIP_TAGS.includes(kid.tagName) || kid.id === '__browzly_injected') continue
      if (count >= maxNodes) {
        truncated = true
        break
      }
      out.push(walk(kid, idx, depth + 1))
    }
    if (out.length) node.ch = out
    return node
  }
  const root = walk(document.documentElement, 0, 0)
  return { root, nodes: count, truncated }
}

function byPath(path) {
  let el = document.documentElement
  for (const k of path) {
    el = el && el.children[k]
    if (!el) return null
  }
  return el
}

function pathOf(el) {
  const path = []
  for (let cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
    path.unshift(Array.prototype.indexOf.call(cur.parentElement.children, cur))
  }
  return path
}

function selectorOf(el) {
  const parts = []
  for (let cur = el; cur && cur.nodeType === 1 && parts.length < 6; cur = cur.parentElement) {
    if (cur.id && /^[A-Za-z][\w-]*$/.test(cur.id)) {
      parts.unshift('#' + cur.id)
      break
    }
    let part = cur.tagName.toLowerCase()
    const cls = typeof cur.className === 'string' ? cur.className.trim().split(/\s+/).filter((c) => /^[A-Za-z_][\w-]*$/.test(c)).slice(0, 2) : []
    if (cls.length) part += '.' + cls.join('.')
    const parent = cur.parentElement
    if (parent) {
      const same = Array.from(parent.children).filter((s) => s.tagName === cur.tagName)
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(cur) + 1})`
    }
    parts.unshift(part)
    if (cur === document.documentElement) break
  }
  return parts.join(' > ')
}

function rectOf(el) {
  const r = el.getBoundingClientRect()
  return { x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY), width: Math.round(r.width), height: Math.round(r.height) }
}

function describeElement(el) {
  const cs = getComputedStyle(el)
  const computed = {}
  for (let i = 0; i < cs.length; i += 1) computed[cs[i]] = cs.getPropertyValue(cs[i])
  const px = (p) => parseFloat(cs.getPropertyValue(p)) || 0
  const box = (prefix, suffix = '') => ['top', 'right', 'bottom', 'left'].map((s) => px(`${prefix}-${s}${suffix}`))
  return {
    path: pathOf(el),
    tag: el.tagName.toLowerCase(),
    id: el.id || null,
    classes: typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 30) : [],
    selector: selectorOf(el),
    attributes: Array.from(el.attributes).slice(0, 30).map((a) => [a.name, a.value.slice(0, 200)]),
    text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 200),
    html: el.outerHTML.length > 1500 ? el.outerHTML.slice(0, 1500) + '…' : el.outerHTML,
    rect: rectOf(el),
    box: { margin: box('margin'), border: box('border', '-width'), padding: box('padding') },
    computed,
  }
}

function inspectElement(path) {
  const el = byPath(path)
  return el ? describeElement(el) : null
}

/** Element under a point given in DOCUMENT coordinates. Scrolls so the point is inside the viewport first. */
function pickElement({ x, y }) {
  const before = { x: window.scrollX, y: window.scrollY }
  window.scrollTo(Math.max(0, x - window.innerWidth / 2), Math.max(0, y - window.innerHeight / 2))
  let el = document.elementFromPoint(x - window.scrollX, y - window.scrollY)
  window.scrollTo(before.x, before.y)
  if (!el) return null
  if (el.id === '__browzly_injected') el = el.parentElement
  return describeElement(el)
}

/** Replace the single tool-owned <style> element. Returns how many top-level rules the browser actually parsed. */
function injectCss(css) {
  let style = document.getElementById('__browzly_injected')
  if (!style) {
    style = document.createElement('style')
    style.id = '__browzly_injected'
    ;(document.head || document.documentElement).appendChild(style)
  }
  style.textContent = css
  let rules = 0
  try {
    rules = style.sheet ? style.sheet.cssRules.length : 0
  } catch {
    rules = 0
  }
  return { rules }
}

function documentSize() {
  const d = document.documentElement
  return { width: Math.max(d.scrollWidth, window.innerWidth), height: Math.max(d.scrollHeight, window.innerHeight) }
}

const FUNCTIONS = { readDomTree, byPath, pathOf, selectorOf, rectOf, describeElement, inspectElement, pickElement, injectCss, documentSize }
const LIB = 'const SKIP_TAGS = ' + JSON.stringify(SKIP_TAGS) + ';\n' + Object.values(FUNCTIONS).map((f) => f.toString()).join('\n')

/** Source for page.evaluate: page.evaluate only serialises one function, so the helpers are shipped together. */
function callInPage(name, arg) {
  if (!FUNCTIONS[name]) throw new Error('unknown page function')
  return '(() => { ' + LIB + '\nreturn ' + name + '(' + JSON.stringify(arg === undefined ? null : arg) + ') })()'
}

module.exports = { callInPage }

