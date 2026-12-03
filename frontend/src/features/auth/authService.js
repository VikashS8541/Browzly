import { account, tablesDB, DATABASE_ID, ID, Permission, Role } from '../../lib/appwrite'
import { clearJwtCache } from '../../lib/api'
import { closeRealtime } from '../../lib/realtimeRegistry'

/** Current user, or null when there is no valid session. */
export async function fetchCurrentUser() {
  try {
    return await account.get()
  } catch (err) {
    if (err.code === 401) return null
    throw err
  }
}

/**
 * Create the user's profile and settings rows on first sign-in. Rows use the user id as row id
 * and are readable/writable only by that user (row-level permissions).
 */
export async function ensureUserRows(user) {
  const owner = [
    Permission.read(Role.user(user.$id)),
    Permission.update(Role.user(user.$id)),
    Permission.delete(Role.user(user.$id)),
  ]
  const ensure = async (tableId, data) => {
    try {
      await tablesDB.getRow({ databaseId: DATABASE_ID, tableId, rowId: user.$id })
    } catch (err) {
      if (err.code !== 404) throw err
      await tablesDB.createRow({ databaseId: DATABASE_ID, tableId, rowId: user.$id, data: { userId: user.$id, ...data }, permissions: owner })
    }
  }
  await ensure('profiles', { displayName: user.name || '' })
  await ensure('settings', { theme: 'system' })
}

export async function signIn({ email, password }) {
  await account.createEmailPasswordSession({ email, password })
  const user = await account.get()
  // Non-critical bootstrap: a failure here must not block signing in.
  await ensureUserRows(user).catch((err) => console.warn('Could not initialise profile rows:', err.message))
  return user
}

export async function signUp({ name, email, password }) {
  await account.create({ userId: ID.unique(), email, password, name })
  return signIn({ email, password })
}

export async function signOut() {
  clearJwtCache()
  closeRealtime()
  try {
    await account.deleteSession({ sessionId: 'current' })
  } catch (err) {
    if (err.code !== 401) throw err // already signed out is fine
  }
}

export async function signOutEverywhere() {
  clearJwtCache()
  closeRealtime()
  await account.deleteSessions()
}

export function requestPasswordReset(email) {
  return account.createRecovery({ email, url: `${window.location.origin}/reset-password` })
}

export function completePasswordReset({ userId, secret, password }) {
  return account.updateRecovery({ userId, secret, password })
}

export async function updateDisplayName(user, name) {
  const updated = await account.updateName({ name })
  await tablesDB
    .updateRow({ databaseId: DATABASE_ID, tableId: 'profiles', rowId: user.$id, data: { displayName: name } })
    .catch((err) => console.warn('Could not update profile row:', err.message))
  return updated
}

export function changePassword({ oldPassword, password }) {
  return account.updatePassword({ password, oldPassword })
}
