import { Suspense } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { PageLoader } from '../components/feedback/PageLoader'
import { AuthLayout } from '../features/auth/AuthLayout'
import { GuestRoute, ProtectedRoute } from '../features/auth/RouteGuards'
import { navItems } from './navigation'
import {
  DashboardPage, FeaturePage, ForgotPasswordPage, LoginPage, NotFoundPage,
  RegisterPage, ResetPasswordPage, SettingsPage, UiKitPage,
} from './lazyPages'

// Items with a `phase` are not built yet and render the honest placeholder.
const featureRoutes = navItems
  .filter((item) => item.path !== '/' && item.path !== '/settings')
  .map((item) => ({ path: item.path, element: <FeaturePage item={item} /> }))

const lazy = (el) => <Suspense fallback={<PageLoader />}>{el}</Suspense>

export const router = createBrowserRouter([
  {
    // Signed-out screens.
    element: <GuestRoute />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: lazy(<LoginPage />) },
          { path: '/register', element: lazy(<RegisterPage />) },
          { path: '/forgot-password', element: lazy(<ForgotPasswordPage />) },
        ],
      },
    ],
  },
  {
    // Reset links are opened from email, possibly while signed in elsewhere: no guest guard.
    element: <AuthLayout />,
    children: [{ path: '/reset-password', element: lazy(<ResetPasswordPage />) }],
  },
  {
    // Everything else requires a session.
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: '/settings', element: <SettingsPage /> },
          ...featureRoutes,
          ...(import.meta.env.DEV ? [{ path: '/dev/ui', element: <UiKitPage /> }] : []),
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
