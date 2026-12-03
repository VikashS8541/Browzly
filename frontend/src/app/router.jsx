import { Suspense } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { PageLoader } from '../components/feedback/PageLoader'
import { AuthLayout } from '../features/auth/AuthLayout'
import { GuestRoute, ProtectedRoute } from '../features/auth/RouteGuards'
import { navItems } from './navigation'
import {
  DashboardPage, FeaturePage, ForgotPasswordPage, HistoryPage, LoginPage, NotFoundPage, ProjectDetailPage,
  ProjectsPage, RegisterPage, ResetPasswordPage, SettingsPage, TestingPage, UiKitPage, InspectorPage, PlaygroundPage,
  JavaScriptPage, NetworkPage, SessionDetailPage, ResponsivePage, VisualPage, AccessibilityPage, PerformancePage, ReportsPage,
} from './lazyPages'

// Items still carrying a `phase` are not built yet and render the honest placeholder.
const featureRoutes = navItems
  .filter((item) => item.phase)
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
          { path: '/projects', element: <ProjectsPage /> },
          { path: '/projects/:id', element: <ProjectDetailPage /> },
          { path: '/testing', element: lazy(<TestingPage />) },
          { path: '/inspector', element: lazy(<InspectorPage />) },
          { path: '/css-playground', element: lazy(<PlaygroundPage />) },
          { path: '/responsive', element: lazy(<ResponsivePage />) },
          { path: '/visual', element: lazy(<VisualPage />) },
          { path: '/accessibility', element: lazy(<AccessibilityPage />) },
          { path: '/performance', element: lazy(<PerformancePage />) },
          { path: '/javascript', element: lazy(<JavaScriptPage />) },
          { path: '/network', element: lazy(<NetworkPage />) },
          { path: '/history', element: <HistoryPage /> },
          { path: '/history/:id', element: lazy(<SessionDetailPage />) },
          { path: '/reports', element: lazy(<ReportsPage />) },
          { path: '/settings', element: <SettingsPage /> },
          ...featureRoutes,
          ...(import.meta.env.DEV ? [{ path: '/dev/ui', element: <UiKitPage /> }] : []),
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
])
