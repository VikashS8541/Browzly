import { useRef } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRunStore } from '../../stores/runStore'
import { useToastStore } from '../../stores/toastStore'
import { saveDiagnostics } from '../diagnostics/diagnosticsApi'
import { useUserId } from '../projects/useProjects'
import { runTest, saveSession } from './testingApi'

/**
 * Run a real test, save it to History together with its findings, and publish it as "the latest run" for the
 * diagnostics pages. A saving failure never hides the real result.
 */
export function useRunTest({ onResult } = {}) {
  const userId = useUserId()
  const qc = useQueryClient()
  const toast = useToastStore((s) => s.push)
  const abortRef = useRef(null)

  const run = useMutation({
    mutationFn: async ({ body, projectId }) => {
      const ctrl = (abortRef.current = new AbortController())
      const startedAt = new Date()
      let out
      let cancelled = false
      try {
        out = await runTest(body, ctrl.signal)
      } catch (err) {
        if (err.name !== 'AbortError') throw err
        cancelled = true
      }
      let saved = true
      let findings = { saved: 0, dropped: 0 }
      let sessionId = null
      try {
        const row = await saveSession({ userId, projectId, url: body.url, viewport: body.viewport, fullPage: body.fullPage, out, startedAt, cancelled })
        sessionId = row.$id
        if (!cancelled) findings = await saveDiagnostics({ userId, sessionId, results: out?.results })
      } catch {
        saved = false
      }
      return { out, cancelled, saved, findings, sessionId, body, projectId }
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['history'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      qc.invalidateQueries({ queryKey: ['projects'] })
      if (res.cancelled) toast('Test cancelled', 'warning')
      else {
        if (!res.saved) toast('The test ran, but saving it to History failed.', 'warning')
        else if (res.findings.dropped) toast(`Saved the ${res.findings.saved} most severe findings (${res.findings.dropped} more were not saved).`, 'info')
        useRunStore.getState().setRun({ url: res.body.url, viewport: res.body.viewport, out: res.out, at: Date.now(), sessionId: res.sessionId, projectId: res.projectId })
        onResult?.(res)
      }
    },
    onError: (err) => toast(err.message, 'danger'),
  })

  return { run, cancel: () => abortRef.current?.abort() }
}
