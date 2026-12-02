import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'
import { GuestRoute, ProtectedRoute } from '../features/auth/RouteGuards'
import LoginPage from '../features/auth/LoginPage'
import RegisterPage from '../features/auth/RegisterPage'
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage'
import ResetPasswordPage from '../features/auth/ResetPasswordPage'
import { friendlyAuthError } from '../features/auth/authErrors'
import * as service from '../features/auth/authService'

vi.mock('../features/auth/authService', () => ({
  fetchCurrentUser: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  signOutEverywhere: vi.fn(),
  requestPasswordReset: vi.fn(),
  completePasswordReset: vi.fn(),
}))

const ada = { $id: 'u1', name: 'Ada', email: 'ada@example.com' }

function renderApp(path) {
  const router = createMemoryRouter(
    [
      {
        element: <GuestRoute />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { element: <ProtectedRoute />, children: [{ path: '/', element: <h1>Secret dashboard</h1> }] },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ user: null, status: 'unauthenticated', notice: null, explicitSignOut: false })
})

describe('route guards', () => {
  it('redirects signed-out users from protected routes to /login', async () => {
    const router = renderApp('/')
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(screen.queryByText('Secret dashboard')).not.toBeInTheDocument()
  })

  it('shows a loader, not the page, while the session is being checked', () => {
    useAuthStore.setState({ status: 'loading' })
    renderApp('/')
    expect(screen.getByRole('status', { name: 'Checking your session' })).toBeInTheDocument()
    expect(screen.queryByText('Secret dashboard')).not.toBeInTheDocument()
  })

  it('does not remember the last page after an explicit sign-out', async () => {
    useAuthStore.setState({ user: ada, status: 'authenticated' })
    const router = renderApp('/')
    expect(await screen.findByText('Secret dashboard')).toBeInTheDocument()
    await act(() => useAuthStore.getState().signOut())
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.state).toBeNull()
  })

  it('lets signed-in users through and bounces them away from /login', async () => {
    useAuthStore.setState({ user: ada, status: 'authenticated' })
    const router = renderApp('/login')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await screen.findByText('Secret dashboard')).toBeInTheDocument()
  })
})

describe('login', () => {
  it('validates before calling Appwrite', async () => {
    const user = userEvent.setup()
    renderApp('/login')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Enter your email')).toBeInTheDocument()
    expect(service.signIn).not.toHaveBeenCalled()
  })

  it('signs in and lands on the dashboard', async () => {
    service.signIn.mockResolvedValue(ada)
    const user = userEvent.setup()
    const router = renderApp('/login')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct horse')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(service.signIn).toHaveBeenCalledWith({ email: 'ada@example.com', password: 'correct horse' })
    expect(useAuthStore.getState().status).toBe('authenticated')
  })

  it('shows a friendly message for invalid credentials', async () => {
    service.signIn.mockRejectedValue(Object.assign(new Error('Invalid credentials'), { type: 'user_invalid_credentials', code: 401 }))
    const user = userEvent.setup()
    renderApp('/login')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.')
    expect(useAuthStore.getState().status).toBe('unauthenticated')
  })

  it('shows the session-expired notice', () => {
    useAuthStore.setState({ notice: 'Your session expired. Please sign in again.' })
    renderApp('/login')
    expect(screen.getByRole('status')).toHaveTextContent('Your session expired')
  })
})

describe('registration', () => {
  it('requires matching passwords of at least 8 characters', async () => {
    const user = userEvent.setup()
    renderApp('/register')
    await user.type(screen.getByLabelText('Name'), 'Ada')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.type(screen.getByLabelText('Confirm password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Use at least 8 characters')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 'long-enough-1')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument()
    expect(service.signUp).not.toHaveBeenCalled()
  })

  it('creates the account and signs in', async () => {
    service.signUp.mockResolvedValue(ada)
    const user = userEvent.setup()
    const router = renderApp('/register')
    await user.type(screen.getByLabelText('Name'), 'Ada')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'long-enough-1')
    await user.type(screen.getByLabelText('Confirm password'), 'long-enough-1')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(service.signUp).toHaveBeenCalledWith({ name: 'Ada', email: 'ada@example.com', password: 'long-enough-1' })
  })

  it('reports an already-registered email', async () => {
    service.signUp.mockRejectedValue(Object.assign(new Error('exists'), { type: 'user_already_exists', code: 409 }))
    const user = userEvent.setup()
    renderApp('/register')
    await user.type(screen.getByLabelText('Name'), 'Ada')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'long-enough-1')
    await user.type(screen.getByLabelText('Confirm password'), 'long-enough-1')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('already exists')
  })
})

describe('password recovery', () => {
  it('shows the same confirmation whether or not the email exists', async () => {
    service.requestPasswordReset.mockRejectedValue(Object.assign(new Error('nf'), { type: 'user_not_found', code: 404 }))
    const user = userEvent.setup()
    renderApp('/forgot-password')
    await user.type(screen.getByLabelText('Email'), 'nobody@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('status')).toHaveTextContent('If an account exists')
  })

  it('rejects a reset page opened without the link parameters', () => {
    renderApp('/reset-password')
    expect(screen.getByRole('alert')).toHaveTextContent('Reset link is incomplete')
  })

  it('completes a reset with the userId and secret from the link', async () => {
    service.completePasswordReset.mockResolvedValue({})
    const user = userEvent.setup()
    renderApp('/reset-password?userId=u1&secret=abc')
    await user.type(screen.getByLabelText('New password'), 'new-password-1')
    await user.type(screen.getByLabelText('Confirm new password'), 'new-password-1')
    await user.click(screen.getByRole('button', { name: 'Update password' }))
    await waitFor(() =>
      expect(service.completePasswordReset).toHaveBeenCalledWith({ userId: 'u1', secret: 'abc', password: 'new-password-1' }),
    )
    expect(await screen.findByText(/Password updated/)).toBeInTheDocument()
  })
})

describe('auth store', () => {
  it('init() resolves to unauthenticated when there is no session', async () => {
    service.fetchCurrentUser.mockResolvedValue(null)
    useAuthStore.setState({ status: 'loading' })
    await useAuthStore.getState().init()
    expect(useAuthStore.getState().status).toBe('unauthenticated')
  })

  it('init() restores an existing session', async () => {
    service.fetchCurrentUser.mockResolvedValue(ada)
    await useAuthStore.getState().init()
    expect(useAuthStore.getState()).toMatchObject({ status: 'authenticated', user: ada })
  })

  it('expire() signs the user out with a notice, only once', () => {
    useAuthStore.setState({ user: ada, status: 'authenticated' })
    useAuthStore.getState().expire()
    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'unauthenticated', notice: expect.stringMatching(/expired/) })
    useAuthStore.setState({ notice: 'x' })
    useAuthStore.getState().expire() // no-op when already signed out
    expect(useAuthStore.getState().notice).toBe('x')
  })

  it('signOut() clears the user', async () => {
    useAuthStore.setState({ user: ada, status: 'authenticated' })
    await useAuthStore.getState().signOut()
    expect(service.signOut).toHaveBeenCalled()
    expect(useAuthStore.getState()).toMatchObject({ user: null, status: 'unauthenticated' })
  })
})

describe('friendlyAuthError', () => {
  it.each([
    [{ type: 'user_invalid_credentials' }, /Incorrect email or password/],
    [{ type: 'general_rate_limit_exceeded' }, /Too many attempts/],
    [{ code: 429 }, /Too many attempts/],
    [{ type: 'user_invalid_token' }, /invalid or has expired/],
    [new TypeError('Failed to fetch'), /Cannot reach Appwrite/],
  ])('maps %j', (err, expected) => {
    expect(friendlyAuthError(err)).toMatch(expected)
  })
})
