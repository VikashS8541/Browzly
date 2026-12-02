import { cn } from '../../lib/cn'

/** Browzly mark: a browser window with a split viewport, hinting at cross-browser comparison. */
export function LogoMark({ className }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn('h-9 w-9', className)}>
      <defs>
        <linearGradient id="bz-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c3aed" />
          <stop offset="0.55" stopColor="#4f46e5" />
          <stop offset="1" stopColor="#0891b2" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#bz-g)" />
      <rect x="6.5" y="8.5" width="19" height="15" rx="3" fill="none" stroke="#fff" strokeWidth="1.8" />
      <path d="M6.5 13h19M16 13v10.5" stroke="#fff" strokeWidth="1.8" />
    </svg>
  )
}

export function Logo({ collapsed }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {!collapsed && <span className="font-display text-lg font-semibold tracking-tight">Browzly</span>}
    </span>
  )
}
