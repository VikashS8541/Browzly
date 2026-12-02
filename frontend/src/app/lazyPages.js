import { lazy } from 'react'

export const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage'))
export const FeaturePage = lazy(() => import('../features/shared/FeaturePage'))
export const NotFoundPage = lazy(() => import('../features/shared/NotFoundPage'))
export const UiKitPage = lazy(() => import('../features/dev/UiKitPage'))
export const ProjectsPage = lazy(() => import('../features/projects/ProjectsPage'))
export const ProjectDetailPage = lazy(() => import('../features/projects/ProjectDetailPage'))
export const HistoryPage = lazy(() => import('../features/history/HistoryPage'))
export const SettingsPage = lazy(() => import('../features/settings/SettingsPage'))
export const LoginPage = lazy(() => import('../features/auth/LoginPage'))
export const RegisterPage = lazy(() => import('../features/auth/RegisterPage'))
export const ForgotPasswordPage = lazy(() => import('../features/auth/ForgotPasswordPage'))
export const ResetPasswordPage = lazy(() => import('../features/auth/ResetPasswordPage'))
