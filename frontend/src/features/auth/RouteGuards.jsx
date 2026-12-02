import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthStore } from '../../stores/authStore'
import { Spinner } from '../../components/ui/Spinner'

function FullPageLoader() {
  return (
    <div className="grid min-h-screen place-items-center">
      <Spinner className="h-8 w-8 text-accent" label="Checking your session" />
    </div>
  )
}

/** Only signed-in users pass; others go to /login and are returned afterwards. */
export function ProtectedRoute() {
  const status = useAuthStore((s) => s.status)
  const explicitSignOut = useAuthStore((s) => s.explicitSignOut)
  const location = useLocation()
  if (status === 'loading') return <FullPageLoader />
  if (status !== 'authenticated') {
    // Remember the page only for forced redirects, never after the user signs out on purpose.
    const state = explicitSignOut ? undefined : { from: location.pathname + location.search }
    return <Navigate to="/login" replace state={state} />
  }
  return <Outlet />
}

/** Sign-in and sign-up screens: signed-in users are sent to the app. */
export function GuestRoute() {
  const status = useAuthStore((s) => s.status)
  const location = useLocation()
  if (status === 'loading') return <FullPageLoader />
  if (status === 'authenticated') return <Navigate to={location.state?.from || '/'} replace />
  return <Outlet />
}
