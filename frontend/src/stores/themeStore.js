import { create } from 'zustand'
import { persist } from 'zustand/middleware'

const systemTheme = () =>
  window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'

export function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
}

/** Persisted under "browzly-theme"; index.html reads the same key before first paint. */
export const useThemeStore = create(
  persist(
    (set, get) => ({
      theme: systemTheme(),
      setTheme: (theme) => {
        applyTheme(theme)
        set({ theme })
      },
      toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
    }),
    {
      name: 'browzly-theme',
      partialize: (s) => ({ theme: s.theme }),
      onRehydrateStorage: () => (state) => state && applyTheme(state.theme),
    },
  ),
)
