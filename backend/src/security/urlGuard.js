const dns = require('node:dns').promises
const ipaddr = require('ipaddr.js')

/** Thrown when a URL must not be fetched. `code` is stable and safe to show; `message` is user-facing. */
class UrlBlockedError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'UrlBlockedError'
    this.code = code
    this.status = 400
  }
}

const MAX_URL_LENGTH = 2048
const BLOCKED_HOST_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain', '.home.arpa']
const BLOCKED_HOSTS = new Set(['localhost', 'metadata', 'metadata.google.internal', 'instance-data'])

/**
 * Only globally routable unicast addresses are allowed. Loopback, private, link-local (incl. cloud metadata),
 * CGNAT, multicast, reserved and embedded-IPv4 transition ranges are all refused.
 */
function isPublicAddress(address) {
  let ip
  try {
    ip = ipaddr.process(address) // unwraps IPv4-mapped IPv6 such as ::ffff:127.0.0.1
  } catch {
    return false
  }
  return ip.range() === 'unicast'
}

function syntaxCheck(raw) {
  if (typeof raw !== 'string' || !raw.trim()) throw new UrlBlockedError('invalid_url', 'Enter a URL')
  if (raw.length > MAX_URL_LENGTH) throw new UrlBlockedError('invalid_url', 'URL is too long')
  if (/[\u0000-\u001f\u007f]/.test(raw)) throw new UrlBlockedError('invalid_url', 'URL contains control characters')
  let url
  try {
    url = new URL(raw.trim())
  } catch {
    throw new UrlBlockedError('invalid_url', 'Enter a valid URL, including http:// or https://')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UrlBlockedError('scheme_blocked', 'Only http and https URLs can be tested')
  }
  if (url.username || url.password) {
    throw new UrlBlockedError('credentials_blocked', 'URLs with embedded credentials are not allowed')
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase()
  if (!host) throw new UrlBlockedError('invalid_url', 'URL has no host')
  if (BLOCKED_HOSTS.has(host) || BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    throw new UrlBlockedError('host_blocked', 'Local and internal hostnames cannot be tested')
  }
  return { url, host }
}

/**
 * Validate a URL and every address its host resolves to. Returns the normalised URL string.
 * `lookup` and `allowPrivate` are injectable: tests use a fake resolver; `allowPrivate` is a development-only
 * escape hatch that callers must never enable in production.
 */
async function assertSafeUrl(raw, { lookup = (h) => dns.lookup(h, { all: true, verbatim: true }), allowPrivate = false } = {}) {
  const { url, host } = syntaxCheck(raw)
  if (allowPrivate) return url.href
  if (ipaddr.isValid(host)) {
    if (!isPublicAddress(host)) throw new UrlBlockedError('ip_blocked', 'Private, loopback and reserved IP addresses cannot be tested')
    return url.href
  }
  let addresses
  try {
    addresses = await lookup(host)
  } catch {
    throw new UrlBlockedError('dns_failed', `Could not resolve ${host}`)
  }
  if (!addresses?.length) throw new UrlBlockedError('dns_failed', `Could not resolve ${host}`)
  // Every record must be public: a host with even one private A/AAAA record is a rebinding/SSRF candidate.
  if (!addresses.every((a) => isPublicAddress(a.address))) {
    throw new UrlBlockedError('ip_blocked', 'This host resolves to a private or reserved address and cannot be tested')
  }
  return url.href
}

module.exports = { assertSafeUrl, isPublicAddress, UrlBlockedError, MAX_URL_LENGTH }
