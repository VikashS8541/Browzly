import { Link } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { engineLabel, STATUS_TONE } from '../../lib/catalog'
import { formatDateTime } from '../../lib/format'

const browsersOf = (s) => (s.browsers?.length ? s.browsers.map(engineLabel).join(', ') : '—')

function DeleteButton({ session, onDelete }) {
  return (
    <Button variant="ghost" size="sm" className="h-8 w-8 px-0" aria-label={`Delete test session for ${session.url}`} title="Delete this session" onClick={() => onDelete(session)}>
      <Trash2 aria-hidden className="h-4 w-4" />
    </Button>
  )
}

/**
 * Table on wide screens, stacked cards on narrow ones. `projectNames` maps projectId to a name (optional).
 * With `onDelete(session)`, every row gets a delete button (the caller confirms and deletes).
 */
export function SessionList({ sessions, projectNames, onDelete }) {
  return (
    <>
      <Card className="hidden overflow-hidden md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Test sessions</caption>
          <thead className="border-b border-line/20 text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">Website</th>
              {projectNames && <th scope="col" className="px-3 py-3 font-medium">Project</th>}
              <th scope="col" className="px-3 py-3 font-medium">Browsers</th>
              <th scope="col" className="px-3 py-3 font-medium">Status</th>
              <th scope="col" className="px-5 py-3 font-medium">Started</th>
              {onDelete && <th scope="col" className="px-3 py-3"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/15">
            {sessions.map((s) => (
              <tr key={s.$id}>
                <td className="max-w-[320px] truncate px-5 py-3 font-medium" title={s.url}><Link className="hover:text-accent hover:underline" to={`/history/${s.$id}`}>{s.url}</Link></td>
                {projectNames && <td className="px-3 py-3 text-muted">{projectNames[s.projectId] ?? '—'}</td>}
                <td className="px-3 py-3 text-muted">{browsersOf(s)}</td>
                <td className="px-3 py-3"><Badge tone={STATUS_TONE[s.status]}>{s.status}</Badge></td>
                <td className="whitespace-nowrap px-5 py-3 text-muted">{formatDateTime(s.startedAt || s.$createdAt)}</td>
                {onDelete && <td className="px-3 py-3 text-right"><DeleteButton session={s} onDelete={onDelete} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <ul className="space-y-3 md:hidden">
        {sessions.map((s) => (
          <li key={s.$id}>
            <Card className="p-4">
              <div className="flex items-start justify-between gap-3">
                <Link to={`/history/${s.$id}`} className="min-w-0 break-all text-sm font-medium hover:text-accent">{s.url}</Link>
                <Badge tone={STATUS_TONE[s.status]}>{s.status}</Badge>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <p className="text-xs text-muted">{browsersOf(s)} · {formatDateTime(s.startedAt || s.$createdAt)}</p>
                {onDelete && <DeleteButton session={s} onDelete={onDelete} />}
              </div>
              {projectNames && projectNames[s.projectId] && <p className="mt-1 text-xs text-muted">Project: {projectNames[s.projectId]}</p>}
            </Card>
          </li>
        ))}
      </ul>
    </>
  )
}
