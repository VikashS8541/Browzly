import { describe, it, expect, vi, beforeEach } from 'vitest'

// Regression: sign-out must always reach Appwrite, whatever happens to the live-update (Socket.IO) code.
// The socket module is made unavailable on purpose: importing it would throw, as a stale chunk or a
// dropped network would after a redeploy.
const calls = []
vi.mock('../lib/appwrite', () => ({
  account: {
    deleteSession: vi.fn(async () => { calls.push('deleteSession') }),
    deleteSessions: vi.fn(async () => { calls.push('deleteSessions') }),
  },
  tablesDB: {},
  DATABASE_ID: 'db',
  ID: {},
  Permission: {},
  Role: {},
}))
vi.mock('../lib/socket', () => {
  throw new Error('socket module unavailable')
})

const { signOut, signOutEverywhere } = await import('../features/auth/authService')
const { registerRealtimeCloser } = await import('../lib/realtimeRegistry')
const { account } = await import('../lib/appwrite')

beforeEach(() => {
  calls.length = 0
  vi.clearAllMocks()
  registerRealtimeCloser(null)
})

describe('sign-out never depends on the Socket.IO module', () => {
  it('signOut completes when the socket module is unavailable (never loaded)', async () => {
    await expect(signOut()).resolves.toBeUndefined()
    expect(account.deleteSession).toHaveBeenCalledWith({ sessionId: 'current' })
  })

  it('signOutEverywhere completes when the socket module is unavailable (never loaded)', async () => {
    await expect(signOutEverywhere()).resolves.toBeUndefined()
    expect(account.deleteSessions).toHaveBeenCalledTimes(1)
  })

  it('does not try to import the socket module just to close a connection that does not exist', async () => {
    // The mock above throws on import; if sign-out imported it, the call would reject.
    await signOut()
    await signOutEverywhere()
    expect(calls).toEqual(['deleteSession', 'deleteSessions'])
  })

  it('closes an open connection first when the socket module was loaded', async () => {
    const close = vi.fn(() => calls.push('closeSocket'))
    registerRealtimeCloser(close)
    await signOut()
    await signOutEverywhere()
    expect(close).toHaveBeenCalledTimes(2)
    expect(calls).toEqual(['closeSocket', 'deleteSession', 'closeSocket', 'deleteSessions'])
  })

  it('still signs out when closing the connection itself throws', async () => {
    registerRealtimeCloser(() => { throw new Error('close failed') })
    await expect(signOut()).resolves.toBeUndefined()
    await expect(signOutEverywhere()).resolves.toBeUndefined()
    expect(account.deleteSession).toHaveBeenCalledTimes(1)
    expect(account.deleteSessions).toHaveBeenCalledTimes(1)
  })

  it('an already-signed-out user (401) is still a clean sign-out, other errors still surface', async () => {
    account.deleteSession.mockRejectedValueOnce(Object.assign(new Error('gone'), { code: 401 }))
    await expect(signOut()).resolves.toBeUndefined()
    account.deleteSession.mockRejectedValueOnce(Object.assign(new Error('server down'), { code: 500 }))
    await expect(signOut()).rejects.toThrow('server down')
  })
})
