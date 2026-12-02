import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Globe } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'

const schema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Enter a website URL')
    .refine((v) => {
      try {
        return ['http:', 'https:'].includes(new URL(v).protocol)
      } catch {
        return false
      }
    }, 'Enter a full URL starting with http:// or https://'),
})

/** Client-side check only. The backend re-validates every URL (SSRF protection arrives in Phase 5). */
export function QuickStart() {
  const navigate = useNavigate()
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema) })
  const onSubmit = ({ url }) => navigate(`/testing?url=${encodeURIComponent(url)}`)

  return (
    <Card className="relative overflow-hidden p-6 sm:p-8">
      <div aria-hidden className="brand-gradient absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-20 blur-3xl" />
      <div className="relative">
        <h2 className="font-display text-xl font-semibold sm:text-2xl">
          Test any site across <span className="text-gradient">real browser engines</span>
        </h2>
        <p className="mt-1.5 max-w-xl text-sm text-muted">
          Enter a URL to start. Browzly runs it in Chromium, Firefox and WebKit and reports what actually happened.
        </p>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-start">
          <Input
            icon={Globe}
            type="url"
            inputMode="url"
            autoComplete="url"
            aria-label="Website URL"
            placeholder="https://example.com"
            error={errors.url?.message}
            className="flex-1"
            {...register('url')}
          />
          <Button type="submit" size="lg" className="h-11 sm:w-auto">
            Start test <ArrowRight aria-hidden className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </Card>
  )
}
