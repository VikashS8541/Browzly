import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { UserMenu } from '../components/layout/UserMenu'
import { Toaster } from '../components/feedback/Toaster'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import * as service from '../features/auth/authService'

vi.mock('../features/auth/authService', () => ({ signOut: vi.fn(), signOutEverywhere: vi.fn() }))

const renderMenu = () =>
  render(<MemoryRouter><UserMenu /><Toaster /></MemoryRouter>)

beforeEach(() => {
  vi.clearAllMocks()
  useToastStore.setState({ toasts: [] })
  useAuthStore.setState({ user: { $id: 'u1', name: 'Ada', email: 'a@example.com' }, status: 'authenticated', notice: null, explicitSignOut: false })
})

describe('UserMenu sign out', () => {
  it('signs out', async () => {
    service.signOut.mockResolvedValue()
    renderMenu()
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(useAuthStore.getState().status).toBe('unauthenticated')
  })

  it('stays signed in and explains when the server rejects the sign-out (e.g. rate limit)', async () => {
    service.signOut.mockRejectedValue(Object.assign(new Error('Rate limit'), { code: 429 }))
    renderMenu()
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not sign out: Too many attempts/)
    expect(useAuthStore.getState().status).toBe('authenticated')
    // and the button is usable again
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled()
  })
})
