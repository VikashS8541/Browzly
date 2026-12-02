import { create } from 'zustand'

/** The latest audit result, shared so the Accessibility and Performance pages can show the same run. */
export const useAuditStore = create((set) => ({
  run: null, // { url, checks, out, sessionId, at }
  setRun: (run) => set({ run }),
  clear: () => set({ run: null }),
}))
