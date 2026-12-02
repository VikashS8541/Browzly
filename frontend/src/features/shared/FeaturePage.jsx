import { Hammer } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { PageHeader } from '../../components/ui/PageHeader'
import { EmptyState } from '../../components/feedback/EmptyState'

/** Honest placeholder for a feature whose roadmap phase has not been built yet. No fake data, no dead buttons. */
export default function FeaturePage({ item }) {
  return (
    <>
      <PageHeader
        title={item.label}
        description={item.description}
        actions={<Badge tone="warning">Planned · Phase {item.phase}</Badge>}
      />
      <EmptyState icon={Hammer} title="Not built yet" description={item.empty} />
    </>
  )
}
