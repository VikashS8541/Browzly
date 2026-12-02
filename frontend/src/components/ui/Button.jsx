import { forwardRef } from 'react'
import { cn } from '../../lib/cn'
import { Spinner } from './Spinner'

const variants = {
  primary: 'brand-gradient text-white shadow-md shadow-accent/20 hover:brightness-110',
  secondary: 'glass text-fg hover:bg-line/10',
  ghost: 'text-muted hover:bg-line/15 hover:text-fg',
  danger: 'bg-danger/15 text-danger hover:bg-danger/25',
}
const sizes = {
  sm: 'h-8 gap-1.5 px-3 text-sm',
  md: 'h-10 gap-2 px-4 text-sm',
  lg: 'h-12 gap-2 px-6 text-base',
  icon: 'h-10 w-10',
}

/** `as` lets a Button render as a router Link or anchor while keeping styling. */
export const Button = forwardRef(function Button(
  { as: Tag = 'button', variant = 'primary', size = 'md', loading = false, className, children, ...props },
  ref,
) {
  const isButton = Tag === 'button'
  return (
    <Tag
      ref={ref}
      {...(isButton ? { type: props.type || 'button', disabled: props.disabled || loading } : {})}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-xl font-medium transition',
        'disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </Tag>
  )
})
