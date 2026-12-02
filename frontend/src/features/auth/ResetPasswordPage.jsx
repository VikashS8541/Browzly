import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { ErrorState } from '../../components/feedback/ErrorState'
import { AuthCard, FormMessage } from './AuthCard'
import { friendlyAuthError } from './authErrors'
import { resetSchema } from './schemas'
import { completePasswordReset } from './authService'

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const userId = params.get('userId')
  const secret = params.get('secret')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(resetSchema) })

  if (!userId || !secret) {
    return (
      <ErrorState
        title="Reset link is incomplete"
        message="Open the link from your email again, or request a new one."
        onRetry={() => navigate('/forgot-password')}
      />
    )
  }

  const onSubmit = async ({ password }) => {
    setError('')
    try {
      await completePasswordReset({ userId, secret, password })
      setDone(true)
    } catch (err) {
      setError(friendlyAuthError(err))
    }
  }

  return (
    <AuthCard
      title="Choose a new password"
      footer={<Link to="/login" className="font-medium text-accent hover:underline">Back to sign in</Link>}
    >
      {done ? (
        <FormMessage tone="success">Password updated. You can now <Link to="/login" className="font-medium underline">sign in</Link>.</FormMessage>
      ) : (
        <>
          <FormMessage>{error}</FormMessage>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <Input label="New password" type="password" autoComplete="new-password" icon={Lock} hint="At least 8 characters" error={errors.password?.message} {...register('password')} />
            <Input label="Confirm new password" type="password" autoComplete="new-password" icon={Lock} error={errors.confirm?.message} {...register('confirm')} />
            <Button type="submit" size="lg" loading={isSubmitting} className="w-full">Update password</Button>
          </form>
        </>
      )}
    </AuthCard>
  )
}
