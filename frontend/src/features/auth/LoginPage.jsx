import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Lock, Mail } from 'lucide-react'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { useAuthStore } from '../../stores/authStore'
import { AuthCard, FormMessage } from './AuthCard'
import { friendlyAuthError } from './authErrors'
import { loginSchema } from './schemas'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const signIn = useAuthStore((s) => s.signIn)
  const notice = useAuthStore((s) => s.notice)
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(loginSchema) })

  const onSubmit = async (values) => {
    setError('')
    try {
      await signIn(values)
      navigate(location.state?.from || '/', { replace: true })
    } catch (err) {
      setError(friendlyAuthError(err))
    }
  }

  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to continue testing."
      footer={<>New to Browzly? <Link to="/register" className="font-medium text-accent hover:underline">Create an account</Link></>}
    >
      <FormMessage tone="info">{!error && notice}</FormMessage>
      <FormMessage>{error}</FormMessage>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Input label="Email" type="email" autoComplete="email" icon={Mail} error={errors.email?.message} {...register('email')} />
        <Input label="Password" type="password" autoComplete="current-password" icon={Lock} error={errors.password?.message} {...register('password')} />
        <div className="text-right">
          <Link to="/forgot-password" className="text-sm text-accent hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" loading={isSubmitting} className="w-full">Sign in</Button>
      </form>
    </AuthCard>
  )
}
