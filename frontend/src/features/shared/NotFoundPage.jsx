import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { EmptyState } from '../../components/feedback/EmptyState'
import { Button } from '../../components/ui/Button'

export default function NotFoundPage() {
  return (
    <EmptyState
      icon={Compass}
      title="Page not found"
      description="That address does not exist in Browzly."
      action={<Button as={Link} to="/">Back to dashboard</Button>}
    />
  )
}
