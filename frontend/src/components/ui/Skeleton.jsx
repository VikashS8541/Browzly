import { cn } from '../../lib/cn'

export function Skeleton({ className }) {
  return <div aria-hidden className={cn('skeleton h-4 w-full', className)} />
}
