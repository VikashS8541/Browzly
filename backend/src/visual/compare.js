const { PNG } = require('pngjs')
const pixelmatch = require('pixelmatch')

const MAX_PIXELS = 16_000_000
const MAX_DIM = 16_000
const MAX_REGIONS = 20
const CELL = 32

class CompareError extends Error {
  constructor(message) {
    super(message)
    this.status = 400
  }
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Validate before decoding: signature and header dimensions are checked so a hostile file cannot make us allocate gigabytes. */
function decodePng(base64, name) {
  if (typeof base64 !== 'string' || !/^[A-Za-z0-9+/=\s]+$/.test(base64)) throw new CompareError(`Image ${name} is not valid base64`)
  const buf = Buffer.from(base64, 'base64')
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIGNATURE)) throw new CompareError(`Image ${name} is not a PNG`)
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  if (!width || !height || width > MAX_DIM || height > MAX_DIM || width * height > MAX_PIXELS) {
    throw new CompareError(`Image ${name} is too large to compare (max ${MAX_PIXELS / 1e6} megapixels)`)
  }
  try {
    return PNG.sync.read(buf)
  } catch {
    throw new CompareError(`Image ${name} could not be decoded`)
  }
}

const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]

/** Group changed pixels into rectangles: mark 32px cells that contain a difference, then merge touching cells. */
function findRegions(mask, width, height) {
  const cols = Math.ceil(width / CELL)
  const rows = Math.ceil(height / CELL)
  const cells = new Uint32Array(cols * rows)
  for (let y = 0; y < height; y += 1) {
    const rowBase = Math.floor(y / CELL) * cols
    for (let x = 0; x < width; x += 1) if (mask[y * width + x]) cells[rowBase + Math.floor(x / CELL)] += 1
  }
  const seen = new Uint8Array(cols * rows)
  const regions = []
  for (let start = 0; start < cells.length; start += 1) {
    if (!cells[start] || seen[start]) continue
    const stack = [start]
    seen[start] = 1
    let minC = cols
    let maxC = 0
    let minR = rows
    let maxR = 0
    let count = 0
    while (stack.length) {
      const i = stack.pop()
      const c = i % cols
      const r = (i - c) / cols
      minC = Math.min(minC, c)
      maxC = Math.max(maxC, c)
      minR = Math.min(minR, r)
      maxR = Math.max(maxR, r)
      count += cells[i]
      for (const [dc, dr] of NEIGHBOURS) {
        const nc = c + dc
        const nr = r + dr
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue
        const j = nr * cols + nc
        if (cells[j] && !seen[j]) {
          seen[j] = 1
          stack.push(j)
        }
      }
    }
    const x = minC * CELL
    const y = minR * CELL
    regions.push({ x, y, width: Math.min(width, (maxC + 1) * CELL) - x, height: Math.min(height, (maxR + 1) * CELL) - y, diffPixels: count })
  }
  return regions.sort((a, b) => b.diffPixels - a.diffPixels).slice(0, MAX_REGIONS)
}

/**
 * Pixel comparison of two PNGs (base64). Differently sized images are compared over their common area, and the
 * area that exists in only one image counts as changed, so a taller page is never reported as identical.
 */
function compareImages(aBase64, bBase64, { threshold = 0.1 } = {}) {
  const a = decodePng(aBase64, 'A')
  const b = decodePng(bBase64, 'B')
  const W = Math.max(a.width, b.width)
  const H = Math.max(a.height, b.height)
  if (W * H > MAX_PIXELS * 1.5) throw new CompareError('The combined image area is too large to compare')
  const cw = Math.min(a.width, b.width)
  const ch = Math.min(a.height, b.height)

  const crop = (img) => {
    if (img.width === cw && img.height === ch) return img.data
    const out = Buffer.alloc(cw * ch * 4)
    for (let y = 0; y < ch; y += 1) img.data.copy(out, y * cw * 4, y * img.width * 4, y * img.width * 4 + cw * 4)
    return out
  }
  const overlapDiff = Buffer.alloc(cw * ch * 4)
  const changed = pixelmatch(crop(a), crop(b), overlapDiff, cw, ch, { threshold, includeAA: false })

  const diff = new PNG({ width: W, height: H })
  const mask = new Uint8Array(W * H)
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const o = (y * W + x) * 4
      if (x >= cw || y >= ch) {
        // exists in only one of the images
        diff.data[o] = 255
        diff.data[o + 1] = 90
        diff.data[o + 2] = 90
        diff.data[o + 3] = 255
        mask[y * W + x] = 1
      } else {
        const s = (y * cw + x) * 4
        diff.data[o] = overlapDiff[s]
        diff.data[o + 1] = overlapDiff[s + 1]
        diff.data[o + 2] = overlapDiff[s + 2]
        diff.data[o + 3] = 255
        if (overlapDiff[s] === 255 && overlapDiff[s + 1] === 0 && overlapDiff[s + 2] === 0) mask[y * W + x] = 1
      }
    }
  }
  const extra = W * H - cw * ch
  const diffPixels = changed + extra
  return {
    width: W,
    height: H,
    diffPixels,
    diffPercent: Math.round((diffPixels / (W * H)) * 100 * 1000) / 1000,
    sizeMismatch: a.width !== b.width || a.height !== b.height ? { a: { width: a.width, height: a.height }, b: { width: b.width, height: b.height } } : null,
    regions: findRegions(mask, W, H),
    diff: { mime: 'image/png', base64: PNG.sync.write(diff).toString('base64') },
  }
}

module.exports = { compareImages, decodePng, CompareError, MAX_PIXELS }
