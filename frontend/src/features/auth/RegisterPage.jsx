import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { Lock, Mail, User } from 'lucide-react'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { useAuthStore } from '../../stores/authStore'
import { AuthCard, FormMessage } from './AuthCard'
import { friendlyAuthError } from './authErrors'
import { registerSchema } from './schemas'

export default function RegisterPage() {
  const navigate = useNavigate()
  const signUp = useAuthStore((s) => s.signUp)
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(registerSchema) })

  const onSubmit = async ({ name, email, password }) => {
    setError('')
    try {
      await signUp({ name, email, password })
      navigate('/', { replace: true })
    } catch (err) {
      setError(friendlyAuthError(err))
    }
  }

  return (
    <AuthCard
      title="Create your account"
      description="Free to start. Your projects and results stay private to you."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-accent hover:underline">Sign in</Link></>}
    >
      <FormMessage>{error}</FormMessage>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <Input label="Name" autoComplete="name" icon={User} error={errors.name?.message} {...register('name')} />
        <Input label="Email" type="email" autoComplete="email" icon={Mail} error={errors.email?.message} {...register('email')} />
        <Input label="Password" type="password" autoComplete="new-password" icon={Lock} hint="At least 8 characters" error={errors.password?.message} {...register('password')} />
        <Input label="Confirm password" type="password" autoComplete="new-password" icon={Lock} error={errors.confirm?.message} {...register('confirm')} />
        <Button type="submit" size="lg" loading={isSubmitting} className="w-full">Create account</Button>
      </form>
    </AuthCard>
  )
}
