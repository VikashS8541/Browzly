import { create } from 'zustand'
import { queryClient } from '../lib/queryClient'
import { setUnauthorizedHandler } from '../lib/api'
import * as auth from '../features/auth/authService'

/**
 * status: 'loading' (checking for an existing session) | 'authenticated' | 'unauthenticated'
 * `notice` carries a one-off message for the login screen (e.g. session expiry).
 */
export const useAuthStore = create((set, get) => ({
  user: null,
  status: 'loading',
  notice: null,

  async init() {
    try {
      const user = await auth.fetchCurrentUser()
      set({ user, status: user ? 'authenticated' : 'unauthenticated' })
    } catch {
      set({ user: null, status: 'unauthenticated', notice: 'Could not verify your session. Please sign in.' })
    }
  },

  async signIn(credentials) {
    const user = await auth.signIn(credentials)
    set({ user, status: 'authenticated', notice: null })
  },

  async signUp(details) {
    const user = await auth.signUp(details)
    set({ user, status: 'authenticated', notice: null })
  },

  async signOut() {
    await auth.signOut()
    queryClient.clear()
    set({ user: null, status: 'unauthenticated', notice: null })
  },

  async signOutEverywhere() {
    await auth.signOutEverywhere()
    queryClient.clear()
    set({ user: null, status: 'unauthenticated', notice: null })
  },

  setUser: (user) => set({ user }),

  /** Called when Appwrite or the backend reports the session is no longer valid. */
  expire() {
    if (get().status !== 'authenticated') return
    queryClient.clear()
    set({ user: null, status: 'unauthenticated', notice: 'Your session expired. Please sign in again.' })
  },

  clearNotice: () => set({ notice: null }),
}))

setUnauthorizedHandler(() => useAuthStore.getState().expire())
