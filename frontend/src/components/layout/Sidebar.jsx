import { NavLink } from 'react-router-dom'
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { navGroups } from '../../app/navigation'
import { Logo } from '../common/Logo'
import { Button } from '../ui/Button'
import { cn } from '../../lib/cn'

function NavItem({ item, collapsed, onNavigate }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.path}
      end={item.path === '/'}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition',
          collapsed && 'justify-center px-0',
          isActive ? 'bg-accent/15 text-fg' : 'text-muted hover:bg-line/12 hover:text-fg',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span aria-hidden className="brand-gradient absolute left-0 top-2 bottom-2 w-1 rounded-full" />}
          <Icon aria-hidden className={cn('h-[18px] w-[18px] shrink-0', isActive && 'text-accent')} />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </>
      )}
    </NavLink>
  )
}

/**
 * `variant="drawer"` is the mobile/tablet overlay version (always expanded, has a close button).
 * `variant="rail"` is the fixed desktop version, collapsible to icons.
 */
export function Sidebar({ variant = 'rail', collapsed = false, onToggle, onClose }) {
  const isCollapsed = variant === 'rail' && collapsed
  return (
    <nav aria-label="Main" className={cn('glass flex h-full flex-col border-y-0 border-l-0', variant === 'drawer' && 'bg-surface shadow-pop')}>
      <div className={cn('flex h-16 shrink-0 items-center', isCollapsed ? 'justify-center' : 'justify-between px-4')}>
        <Logo collapsed={isCollapsed} />
        {variant === 'drawer' && (
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close navigation">
            <X aria-hidden className="h-5 w-5" />
          </Button>
        )}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 pb-4 pt-2">
        {navGroups.map((group) => (
          <div key={group.label}>
            {isCollapsed ? (
              <div aria-hidden className="mx-3 mb-2 border-t border-line/20" />
            ) : (
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted/80">{group.label}</p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.path}>
                  <NavItem item={item} collapsed={isCollapsed} onNavigate={onClose} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {variant === 'rail' && (
        <div className="shrink-0 border-t border-line/20 p-3">
          <Button
            variant="ghost"
            onClick={onToggle}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            className={cn('w-full', collapsed ? 'px-0' : 'justify-start')}
          >
            {collapsed ? <PanelLeftOpen aria-hidden className="h-[18px] w-[18px]" /> : <PanelLeftClose aria-hidden className="h-[18px] w-[18px]" />}
            {!collapsed && 'Collapse'}
          </Button>
        </div>
      )}
    </nav>
  )
}
