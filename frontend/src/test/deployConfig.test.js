import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

const root = path.resolve(import.meta.dirname, '../..')
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')

describe('hosting config', () => {
  const vercel = JSON.parse(read('vercel.json'))
  const csp = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value

  it('the CSP allows exactly the inline theme script in index.html (by hash)', () => {
    const inline = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    expect(inline).toHaveLength(1)
    const hash = 'sha256-' + crypto.createHash('sha256').update(inline[0][1]).digest('base64')
    expect(csp).toContain(`'${hash}'`)
  })

  it('the CSP forbids scripts from anywhere else, framing and plugins', () => {
    expect(csp).toMatch(/script-src 'self' 'sha256-[^']+';/)
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/)
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
  })

  it('unknown paths are rewritten to the single-page app', () => {
    expect(vercel.rewrites).toContainEqual({ source: '/(.*)', destination: '/index.html' })
  })
})
