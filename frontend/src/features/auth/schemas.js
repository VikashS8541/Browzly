import { z } from 'zod'

const email = z.string().trim().min(1, 'Enter your email').email('Enter a valid email address')
// Appwrite requires 8-256 characters.
const password = z.string().min(8, 'Use at least 8 characters').max(256, 'Password is too long')

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
})

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name').max(128),
    email,
    password,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })

export const forgotSchema = z.object({ email })

export const resetSchema = z
  .object({ password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })

export const profileSchema = z.object({ name: z.string().trim().min(1, 'Enter your name').max(128) })

export const changePasswordSchema = z
  .object({ oldPassword: z.string().min(1, 'Enter your current password'), password, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })
