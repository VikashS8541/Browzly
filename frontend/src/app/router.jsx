import { createBrowserRouter } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { navItems } from './navigation'
import { DashboardPage, FeaturePage, NotFoundPage, UiKitPage } from './lazyPages'


const featureRoutes = navItems
  .filter((item) => item.path !== '/')
  .map((item) => ({ path: item.path, element: <FeaturePage item={item} /> }))

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <DashboardPage /> },
      ...featureRoutes,
      ...(import.meta.env.DEV ? [{ path: '/dev/ui', element: <UiKitPage /> }] : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
