import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAuthStore } from '../../stores/authStore'
import { useToastStore } from '../../stores/toastStore'
import { friendlyAuthError } from '../../features/auth/authErrors'
import { Button } from '../ui/Button'

/** Account link (to Settings) and sign-out. */
export function UserMenu() {
  const user = useAuthStore((s) => s.user)
  const signOut = useAuthStore((s) => s.signOut)
  const toast = useToastStore((s) => s.push)
  const [busy, setBusy] = useState(false)
  if (!user) return null
  const label = user.name || user.email
  const logout = async () => {
    setBusy(true)
    try {
      await signOut()
    } catch (err) {
      // The session is still valid on the server, so stay signed in and say why.
      toast(`Could not sign out: ${friendlyAuthError(err)}`, 'danger')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex items-center gap-1.5">
      <Link
        to="/settings"
        title={`${label} — account settings`}
        className="flex h-10 items-center gap-2 rounded-xl px-1.5 transition hover:bg-line/15 sm:pr-3"
      >
        <span aria-hidden className="brand-gradient grid h-8 w-8 place-items-center rounded-lg text-sm font-semibold text-white">
          {label.charAt(0).toUpperCase()}
        </span>
        <span className="sr-only max-w-[160px] truncate text-sm font-medium md:not-sr-only md:block">{label}</span>
        <span className="sr-only">, account settings</span>
      </Link>
      <Button variant="ghost" size="icon" onClick={logout} loading={busy} aria-label="Sign out" title="Sign out">
        {!busy && <LogOut aria-hidden className="h-5 w-5" />}
      </Button>
    </div>
  )
}
