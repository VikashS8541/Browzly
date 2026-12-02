import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router-dom'
import { Mail } from 'lucide-react'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { AuthCard, FormMessage } from './AuthCard'
import { friendlyAuthError } from './authErrors'
import { forgotSchema } from './schemas'
import { requestPasswordReset } from './authService'

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(forgotSchema) })

  const onSubmit = async ({ email }) => {
    setError('')
    try {
      await requestPasswordReset(email)
      setSent(true)
    } catch (err) {
      // Do not reveal whether an address is registered.
      if (err.type === 'user_not_found') return setSent(true)
      setError(friendlyAuthError(err))
    }
  }

  return (
    <AuthCard
      title="Reset your password"
      description="Enter your email and we will send you a reset link."
      footer={<Link to="/login" className="font-medium text-accent hover:underline">Back to sign in</Link>}
    >
      {sent ? (
        <FormMessage tone="success">If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.</FormMessage>
      ) : (
        <>
          <FormMessage>{error}</FormMessage>
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
            <Input label="Email" type="email" autoComplete="email" icon={Mail} error={errors.email?.message} {...register('email')} />
            <Button type="submit" size="lg" loading={isSubmitting} className="w-full">Send reset link</Button>
          </form>
        </>
      )}
    </AuthCard>
  )
}
