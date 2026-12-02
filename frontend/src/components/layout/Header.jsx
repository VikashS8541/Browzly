import { Menu } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { navItems } from '../../app/navigation'
import { LogoMark } from '../common/Logo'
import { Button } from '../ui/Button'
import { ThemeToggle } from './ThemeToggle'
import { BackendStatus } from './BackendStatus'
import { UserMenu } from './UserMenu'

export function Header({ onOpenNav, showMenuButton }) {
  const { pathname } = useLocation()
  const current = navItems.find((i) => (i.path === '/' ? pathname === '/' : pathname.startsWith(i.path)))
  return (
    <header className="glass sticky top-0 z-30 flex h-16 items-center gap-3 border-x-0 border-t-0 px-4 sm:px-6">
      {showMenuButton && (
        <>
          <Button variant="ghost" size="icon" onClick={onOpenNav} aria-label="Open navigation">
            <Menu aria-hidden className="h-5 w-5" />
          </Button>
          <LogoMark className="h-8 w-8 sm:hidden" />
        </>
      )}
      <p className="min-w-0 flex-1 truncate font-display text-sm font-medium text-muted">
        {current ? current.label : pathname.startsWith('/dev/') ? 'UI kit' : 'Not found'}
      </p>
      <BackendStatus />
      <ThemeToggle />
      <UserMenu />
    </header>
  )
}
