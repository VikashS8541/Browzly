import { useCallback, useEffect } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useInspectorStore } from '../../stores/inspectorStore'
import { useToastStore } from '../../stores/toastStore'
import * as api from './inspectorApi'

/** Server says the session is gone (expired, replaced, or the engine restarted). */
const isGone = (err) => err?.status === 404 || err?.status === 410

/** Actions for the shared inspector session. Errors become toasts; a vanished session resets the UI honestly. */
export function useInspector() {
  const store = useInspectorStore()
  const toast = useToastStore((s) => s.push)
  const { session } = store

  const fail = useCallback(
    (err) => {
      if (isGone(err)) {
        useInspectorStore.getState().clear()
        toast('The inspector session ended (it expires after 5 minutes of inactivity). Open it again to continue.', 'warning')
      } else {
        toast(err.message || 'Inspector request failed', 'danger')
      }
    },
    [toast],
  )

  const open = useMutation({
    mutationFn: (payload) => api.openSession(payload),
    onSuccess: (out) => useInspectorStore.getState().setOpened(out),
    onError: fail,
  })

  const applySnapshot = (out) => {
    const s = useInspectorStore.getState()
    if (out.session) s.setSession(out.session)
    if (out.snapshot) s.setSnapshot(out.snapshot)
  }

  const refreshSelected = async (id, path) => {
    try {
      const { element } = await api.getElement(id, path)
      useInspectorStore.getState().setSelected(element)
    } catch (err) {
      if (err.status === 404 && err.message.includes('element')) useInspectorStore.getState().setSelected(null)
      else throw err
    }
  }

  const run = useMutation({
    mutationFn: async (fn) => fn(),
    onError: fail,
  })

  // Errors are already surfaced by onError (toast); callers that do not need the result must not see an unhandled rejection.
  const quiet = (promise) => promise.catch(() => {})

  const pick = (point) =>
    quiet(run.mutateAsync(async () => {
      const { element } = await api.pickAt(session.id, point)
      useInspectorStore.getState().setSelected(element)
    }))

  const selectPath = (path) => quiet(run.mutateAsync(() => refreshSelected(session.id, path)))

  const loadDom = () =>
    quiet(run.mutateAsync(async () => {
      const { dom } = await api.getDom(session.id)
      useInspectorStore.getState().setDom(dom)
    }))

  const applyCss = (css) =>
    run.mutateAsync(async () => {
      const out = await api.applyCss(session.id, css)
      applySnapshot(out)
      useInspectorStore.getState().setCss(css)
      const path = useInspectorStore.getState().selected?.path
      if (path) await refreshSelected(session.id, path) // computed styles changed
      return out
    })

  const resize = (viewport) =>
    quiet(run.mutateAsync(async () => {
      applySnapshot(await api.setViewport(session.id, viewport))
      const path = useInspectorStore.getState().selected?.path
      if (path) await refreshSelected(session.id, path)
    }))

  const refresh = () =>
    quiet(run.mutateAsync(async () => {
      applySnapshot(await api.takeScreenshot(session.id))
    }))

  const end = async () => {
    const id = session?.id
    useInspectorStore.getState().clear()
    if (id) await api.closeSession(id).catch(() => {}) // already gone is fine
  }

  // Keep the session alive while a page that uses it is open, and notice if the server dropped it.
  useEffect(() => {
    if (!session?.id) return undefined
    const id = session.id
    const t = setInterval(() => {
      api.getSession(id).then((out) => useInspectorStore.getState().setSession(out.session)).catch(fail)
    }, 60 * 1000)
    return () => clearInterval(t)
  }, [session?.id, fail])

  return { ...store, open, pick, selectPath, loadDom, applyCss, resize, refresh, end, busy: run.isPending || open.isPending }
}
