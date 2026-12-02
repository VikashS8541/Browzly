import { create } from 'zustand'

let nextId = 1
const TOAST_MS = 5000

export const useToastStore = create((set, get) => ({
  toasts: [],
  push(message, tone = 'info') {
    const id = nextId++
    set((s) => ({ toasts: [...s.toasts, { id, message, tone }].slice(-4) }))
    setTimeout(() => get().dismiss(id), TOAST_MS)
    return id
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))
