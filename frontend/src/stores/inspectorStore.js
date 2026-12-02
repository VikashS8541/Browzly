import { create } from 'zustand'

/**
 * The active Live Inspector session, shared by the Inspector and CSS Playground pages so switching pages keeps the
 * same browser page open. The server owns the real session and expires it when idle; this only mirrors it.
 */
export const useInspectorStore = create((set) => ({
  session: null, // { id, engine, label, browserVersion, url, title, viewport, expiresAt, cssRules, ... }
  snapshot: null, // latest screenshot { base64, mime, captured, viewport, truncated }
  baseline: null, // screenshot before any injected CSS, for before/after
  selected: null, // element details from the server
  dom: null,
  css: '', // CSS currently applied to the page
  setOpened: ({ session, snapshot }) => set({ session, snapshot, baseline: snapshot, selected: null, dom: null, css: '' }),
  setSession: (session) => set({ session }),
  setSnapshot: (snapshot) => set({ snapshot }),
  setBaseline: (baseline) => set({ baseline }),
  setSelected: (selected) => set({ selected }),
  setDom: (dom) => set({ dom }),
  setCss: (css) => set({ css }),
  clear: () => set({ session: null, snapshot: null, baseline: null, selected: null, dom: null, css: '' }),
}))
