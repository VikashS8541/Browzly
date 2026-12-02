import { Link, Outlet } from 'react-router-dom'
import { Logo } from '../../components/common/Logo'
import { ThemeToggle } from '../../components/layout/ThemeToggle'
import { appwriteConfigured } from '../../lib/appwrite'
import { ErrorState } from '../../components/feedback/ErrorState'

/** Centered glass card used by sign-in, sign-up and password recovery screens. */
export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex h-16 items-center justify-between px-4 sm:px-8">
        <Link to="/" aria-label="Browzly home"><Logo /></Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16 pt-4">
        <div className="w-full max-w-md animate-fade-up">
          {appwriteConfigured ? (
            <Outlet />
          ) : (
            <ErrorState
              title="Appwrite is not configured"
              message="Set VITE_APPWRITE_ENDPOINT and VITE_APPWRITE_PROJECT_ID in frontend/.env, then restart the dev server."
            />
          )}
        </div>
      </main>
    </div>
  )
}
