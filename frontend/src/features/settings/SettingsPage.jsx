import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { LogOut, Moon, Sun } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { Skeleton } from '../../components/ui/Skeleton'
import { fetchRunners } from './runnersApi'
import { PageHeader } from '../../components/ui/PageHeader'
import { Card, CardHeader } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { FormMessage } from '../auth/AuthCard'
import { friendlyAuthError } from '../auth/authErrors'
import { changePassword, updateDisplayName } from '../auth/authService'
import { changePasswordSchema, profileSchema } from '../auth/schemas'
import { useAuthStore } from '../../stores/authStore'
import { useThemeStore } from '../../stores/themeStore'
import { cn } from '../../lib/cn'

function ProfileCard() {
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const [msg, setMsg] = useState(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user.name },
  })
  const onSubmit = async ({ name }) => {
    setMsg(null)
    try {
      setUser(await updateDisplayName(user, name))
      setMsg({ tone: 'success', text: 'Profile updated.' })
    } catch (err) {
      setMsg({ tone: 'danger', text: friendlyAuthError(err) })
    }
  }
  return (
    <Card>
      <CardHeader title="Profile" description="How your name appears in Browzly." />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 p-5">
        {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
        <Input label="Name" autoComplete="name" error={errors.name?.message} {...register('name')} />
        <Input label="Email" value={user.email} readOnly hint="Email changes are not supported yet." />
        <Button type="submit" loading={isSubmitting}>Save changes</Button>
      </form>
    </Card>
  )
}

function PasswordCard() {
  const [msg, setMsg] = useState(null)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(changePasswordSchema) })
  const onSubmit = async ({ oldPassword, password }) => {
    setMsg(null)
    try {
      await changePassword({ oldPassword, password })
      reset()
      setMsg({ tone: 'success', text: 'Password changed.' })
    } catch (err) {
      setMsg({ tone: 'danger', text: friendlyAuthError(err) })
    }
  }
  return (
    <Card>
      <CardHeader title="Password" description="Use a long, unique password." />
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4 p-5">
        {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
        <Input label="Current password" type="password" autoComplete="current-password" error={errors.oldPassword?.message} {...register('oldPassword')} />
        <Input label="New password" type="password" autoComplete="new-password" hint="At least 8 characters" error={errors.password?.message} {...register('password')} />
        <Input label="Confirm new password" type="password" autoComplete="new-password" error={errors.confirm?.message} {...register('confirm')} />
        <Button type="submit" loading={isSubmitting}>Change password</Button>
      </form>
    </Card>
  )
}

function RunnersCard() {
  const q = useQuery({ queryKey: ['runners'], queryFn: fetchRunners, staleTime: 60 * 1000, retry: 1 })
  return (
    <Card>
      <CardHeader title="Test runners" description="Where Browzly runs your tests. Availability is measured when you open this page." />
      <div className="space-y-3 p-5">
        {q.isPending ? <Skeleton className="h-16 rounded-xl" /> : q.isError ? (
          <p role="alert" className="text-sm text-danger">Cannot load runners: {q.error.message}</p>
        ) : q.data.runners.map((r) => (
          <div key={r.id} aria-label={`Runner ${r.label}`} className="rounded-xl border border-line/20 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{r.label}</span>
              <Badge tone={r.available ? 'success' : 'danger'}>{r.available ? 'Available' : 'Unavailable'}</Badge>
              <Badge>{r.kind}</Badge>
              {r.default && <Badge tone="accent">Default</Badge>}
            </div>
            {r.description && <p className="mt-1 text-muted">{r.description}</p>}
            {r.detail && <p className="mt-1 text-xs text-muted">{r.detail}</p>}
            {r.engines.length > 0 && (
              <ul className="mt-2 space-y-0.5 text-xs text-muted">
                {r.engines.map((e) => <li key={e.id}>{e.label}: {e.available ? `ready${e.version ? ` (version ${e.version})` : ''}` : 'not installed'}</li>)}
              </ul>
            )}
          </div>
        ))}
      </div>
    </Card>
  )
}

function AppearanceCard() {
  const theme = useThemeStore((s) => s.theme)
  const setTheme = useThemeStore((s) => s.setTheme)
  const options = [{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }]
  return (
    <Card>
      <CardHeader title="Appearance" description="Applies immediately and is remembered on this device." />
      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3 p-5">
        {options.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value}
            onClick={() => setTheme(value)}
            className={cn(
              'flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-medium transition',
              theme === value ? 'border-accent bg-accent/15 text-fg' : 'border-line/30 text-muted hover:bg-line/10',
            )}
          >
            <Icon aria-hidden className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>
    </Card>
  )
}

function SessionCard() {
  const signOutEverywhere = useAuthStore((s) => s.signOutEverywhere)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async () => {
    setBusy(true)
    setError('')
    try {
      await signOutEverywhere()
    } catch (err) {
      setError(friendlyAuthError(err))
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader title="Sessions" description="Sign out of Browzly on every browser and device, including this one." />
      <div className="p-5">
        <FormMessage>{error}</FormMessage>
        <Button variant="danger" onClick={run} loading={busy}>
          <LogOut aria-hidden className="h-4 w-4" /> Sign out everywhere
        </Button>
      </div>
    </Card>
  )
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile, security and preferences." />
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileCard />
        <PasswordCard />
        <AppearanceCard />
        <RunnersCard />
        <SessionCard />
      </div>
    </>
  )
}
