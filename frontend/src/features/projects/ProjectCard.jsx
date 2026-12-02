import { Link } from 'react-router-dom'
import { Globe } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Badge } from '../../components/ui/Badge'
import { relativeTime } from '../../lib/format'

export function ProjectCard({ project }) {
  const archived = project.status === 'archived'
  return (
    <Card as="article" className="group relative p-5 transition hover:border-accent/50">
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 truncate font-display text-base font-semibold">
          {/* The whole card is clickable through this link's stretched ::after. */}
          <Link to={`/projects/${project.$id}`} className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent">
            {project.name}
          </Link>
        </h2>
        {archived && <Badge tone="warning">Archived</Badge>}
      </div>
      <p className="mt-1.5 line-clamp-2 min-h-10 text-sm text-muted">{project.description || 'No description'}</p>
      <div className="mt-4 flex items-center justify-between text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Globe aria-hidden className="h-3.5 w-3.5" />
          {project.websiteCount} {project.websiteCount === 1 ? 'website' : 'websites'}
        </span>
        <span>Updated {relativeTime(project.$updatedAt)}</span>
      </div>
    </Card>
  )
}
