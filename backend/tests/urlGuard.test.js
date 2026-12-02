import { describe, it, expect } from 'vitest'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const { assertSafeUrl, isPublicAddress } = require('../src/security/urlGuard')

const pub = async () => [{ address: '93.184.216.34', family: 4 }]
const ok = (u, lookup = pub) => assertSafeUrl(u, { lookup })
const blocked = async (u, code, lookup = pub) => {
  await expect(assertSafeUrl(u, { lookup })).rejects.toMatchObject({ code })
}

describe('assertSafeUrl: syntax and scheme', () => {
  it('accepts and normalises public http(s) URLs', async () => {
    expect(await ok('https://example.com')).toBe('https://example.com/')
    expect(await ok('  http://example.com/a?b=1#c ')).toBe('http://example.com/a?b=1#c')
  })
  it.each(['', '   ', 'not a url', 'example.com'])('rejects invalid input %j', (u) => blocked(u, 'invalid_url'))
  it.each(['file:///etc/passwd', 'ftp://example.com', 'javascript:alert(1)', 'data:text/html,hi', 'gopher://example.com', 'chrome://settings', 'about:blank', 'ws://example.com'])(
    'rejects scheme %s', (u) => blocked(u, 'scheme_blocked'),
  )
  it('rejects embedded credentials', () => blocked('https://user:pass@example.com', 'credentials_blocked'))
  it('rejects control characters and oversize URLs', async () => {
    await blocked('https://example.com/\u0000', 'invalid_url')
    await blocked('https://example.com/' + 'a'.repeat(2100), 'invalid_url')
  })
  it('rejects non-string input', () => blocked(undefined, 'invalid_url'))
})

describe('assertSafeUrl: local and private destinations', () => {
  it.each([
    'http://localhost', 'http://localhost:4000/api', 'http://foo.localhost', 'http://printer.local',
    'http://metadata.google.internal/computeMetadata/v1/', 'http://db.internal', 'http://LOCALHOST./',
  ])('blocks hostname %s', (u) => blocked(u, 'host_blocked'))

  it.each([
    'http://127.0.0.1', 'http://127.1', 'http://2130706433', 'http://0x7f000001', 'http://0177.0.0.1',
    'http://10.0.0.5', 'http://172.16.0.1', 'http://172.31.255.255', 'http://192.168.1.1',
    'http://169.254.169.254/latest/meta-data/', 'http://100.64.0.1', 'http://0.0.0.0', 'http://255.255.255.255',
    'http://224.0.0.1', 'http://[::1]/', 'http://[::]/', 'http://[fe80::1]/', 'http://[fc00::1]/', 'http://[fd00:ec2::254]/',
    'http://[::ffff:127.0.0.1]/', 'http://[::ffff:10.0.0.1]/', 'http://[64:ff9b::7f00:1]/',
  ])('blocks IP literal %s', (u) => blocked(u, 'ip_blocked'))

  it('allows public IP literals', async () => {
    expect(await ok('http://93.184.216.34/')).toBe('http://93.184.216.34/')
    expect(await ok('http://[2606:4700:4700::1111]/')).toContain('2606:4700')
  })
})

describe('assertSafeUrl: DNS resolution', () => {
  it('blocks hosts that resolve to private addresses (e.g. 127.0.0.1.nip.io style)', () =>
    blocked('http://rebind.example', 'ip_blocked', async () => [{ address: '127.0.0.1', family: 4 }]))
  it('blocks when ANY resolved record is private (mixed answers)', () =>
    blocked('http://mixed.example', 'ip_blocked', async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.1', family: 4 }]))
  it('blocks IPv6 loopback and metadata answers', async () => {
    await blocked('http://a.example', 'ip_blocked', async () => [{ address: '::1', family: 6 }])
    await blocked('http://b.example', 'ip_blocked', async () => [{ address: '169.254.169.254', family: 4 }])
  })
  it('reports resolution failures and empty answers', async () => {
    await blocked('http://nx.example', 'dns_failed', async () => { throw new Error('ENOTFOUND') })
    await blocked('http://empty.example', 'dns_failed', async () => [])
  })
  it('allowPrivate (dev only) skips address checks but still enforces scheme and credentials', async () => {
    expect(await assertSafeUrl('http://127.0.0.1:3000', { allowPrivate: true })).toBe('http://127.0.0.1:3000/')
    await expect(assertSafeUrl('file:///etc/passwd', { allowPrivate: true })).rejects.toMatchObject({ code: 'scheme_blocked' })
  })
})

describe('isPublicAddress', () => {
  it('classifies addresses', () => {
    expect(isPublicAddress('8.8.8.8')).toBe(true)
    expect(isPublicAddress('192.168.0.1')).toBe(false)
    expect(isPublicAddress('::ffff:8.8.8.8')).toBe(true)
    expect(isPublicAddress('garbage')).toBe(false)
  })
})
