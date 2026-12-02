import { create } from 'zustand'

/** The user's current test job (one at a time per user), updated live from the server. */
export const useJobStore = create((set) => ({
  job: null,
  setJob: (job) => set({ job }),
  clear: () => set({ job: null }),
}))
