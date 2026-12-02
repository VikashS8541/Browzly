import { Suspense, useEffect, useRef } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useUiStore } from '../../stores/uiStore'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { ErrorBoundary } from '../feedback/ErrorBoundary'
import { PageLoader } from '../feedback/PageLoader'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { Toaster } from '../feedback/Toaster'
import { cn } from '../../lib/cn'

export function AppShell() {
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const collapsed = useUiStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const mobileOpen = useUiStore((s) => s.mobileNavOpen)
  const setMobileNav = useUiStore((s) => s.setMobileNav)
  const { pathname } = useLocation()
  const mainRef = useRef(null)
  const menuOpenedFrom = useRef(null)

  // Close the drawer on navigation and whenever we grow into the desktop layout.
  useEffect(() => setMobileNav(false), [pathname, isDesktop, setMobileNav])

  // Move focus to the page on navigation (screen reader + keyboard friendly).
  useEffect(() => mainRef.current?.focus({ preventScroll: true }), [pathname])

  // Drawer: Escape closes, body scroll locks, focus returns to the opener.
  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e) => e.key === 'Escape' && setMobileNav(false)
    document.addEventListener('keydown', onKey)
    document.querySelector('[aria-label="Close navigation"]')?.focus()
    document.body.style.overflow = 'hidden'
    const opener = menuOpenedFrom.current
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      opener?.focus?.()
    }
  }, [mobileOpen, setMobileNav])

  const openNav = () => {
    menuOpenedFrom.current = document.activeElement
    setMobileNav(true)
  }

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>

      {isDesktop ? (
        <aside className={cn('fixed inset-y-0 left-0 z-40 transition-[width] duration-200', collapsed ? 'w-[76px]' : 'w-[264px]')}>
          <Sidebar collapsed={collapsed} onToggle={toggleSidebar} />
        </aside>
      ) : (
        <>
          <div
            aria-hidden
            onClick={() => setMobileNav(false)}
            className={cn('fixed inset-0 z-40 bg-black/50 transition-opacity', mobileOpen ? 'opacity-100' : 'pointer-events-none opacity-0')}
          />
          <aside
            role={mobileOpen ? 'dialog' : undefined}
            aria-modal={mobileOpen || undefined}
            aria-label="Navigation"
            inert={!mobileOpen}
            className={cn(
              'fixed inset-y-0 left-0 z-50 w-[min(300px,85vw)] transition-transform duration-200',
              mobileOpen ? 'translate-x-0' : '-translate-x-full',
            )}
          >
            <Sidebar variant="drawer" onClose={() => setMobileNav(false)} />
          </aside>
        </>
      )}

      <div className={cn('transition-[padding] duration-200', isDesktop && (collapsed ? 'pl-[76px]' : 'pl-[264px]'))}>
        <Header onOpenNav={openNav} showMenuButton={!isDesktop} />
        <main id="main" ref={mainRef} tabIndex={-1} className="mx-auto w-full max-w-[1400px] px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8">
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<PageLoader />}>
              <div className="animate-fade-up">
                <Outlet />
              </div>
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <Toaster />
    </div>
  )
}
