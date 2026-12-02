import { create } from 'zustand'

/** The most recent real test run, shared by Browser Testing, JavaScript Diagnostics and Network Inspector. */
export const useRunStore = create((set) => ({
  run: null, // { url, viewport, out, at, sessionId, projectId }
  setRun: (run) => set({ run }),
  clear: () => set({ run: null }),
}))
