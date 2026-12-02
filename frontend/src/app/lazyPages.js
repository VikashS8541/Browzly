import { lazy } from 'react'

export const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage'))
export const FeaturePage = lazy(() => import('../features/shared/FeaturePage'))
export const NotFoundPage = lazy(() => import('../features/shared/NotFoundPage'))
export const UiKitPage = lazy(() => import('../features/dev/UiKitPage'))
