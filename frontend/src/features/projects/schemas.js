import { z } from 'zod'
import { ENGINES, VIEWPORT_MAX, VIEWPORT_MIN } from '../../lib/catalog'
import { normalizeHttpUrl } from '../../lib/format'

export const projectSchema = z.object({
  name: z.string().trim().min(1, 'Give the project a name').max(120, 'Keep the name under 120 characters'),
  description: z.string().trim().max(1000, 'Keep the description under 1000 characters'),
})

export const websiteSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Enter a URL')
    .refine((v) => normalizeHttpUrl(v) !== null, 'Enter a full URL starting with http:// or https://'),
  label: z.string().trim().max(120, 'Keep the label under 120 characters'),
})

const dimension = (name) =>
  z.coerce
    .number({ message: `Enter a ${name}` })
    .int(`${name[0].toUpperCase()}${name.slice(1)} must be a whole number`)
    .min(VIEWPORT_MIN, `Minimum ${VIEWPORT_MIN}px`)
    .max(VIEWPORT_MAX, `Maximum ${VIEWPORT_MAX}px`)

export const configSchema = z.object({
  name: z.string().trim().min(1, 'Name this configuration').max(120),
  browsers: z.array(z.enum(ENGINES.map((e) => e.id))).min(1, 'Choose at least one browser engine'),
  width: dimension('width'),
  height: dimension('height'),
})
