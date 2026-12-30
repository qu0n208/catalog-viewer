import { z } from 'zod'

/** Validated environment variables. VITE_ variables are embedded in the
 * client bundle and public: never put secrets here.
 * VITE_API_BASE_URL should normally be a same-origin path (e.g. /api).
 * Pointing it at another origin also requires adding that origin to the
 * CSP connect-src (vite.config.ts and the production headers); otherwise
 * requests are blocked by CSP. */
const envSchema = z.object({
  VITE_API_BASE_URL: z
    .string()
    .min(1)
    .refine((v) => v.startsWith('/') || v.startsWith('https://'), {
      message: 'VITE_API_BASE_URL must be a same-origin path or an https:// URL',
    })
    .default('/api'),
  // Sends the development-administrator header on definition saves.
  // The API only honors it when its own DEV_ADMIN_ENABLED is set
  // outside production; never enable either in a public deployment.
  VITE_DEV_ADMIN_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
})

const parsed = envSchema.safeParse(import.meta.env)
if (!parsed.success) {
  // Do not white-screen on a misconfiguration: fall back to defaults and
  // surface the problem in the console for the operator.
  console.error('Invalid environment variables, falling back to defaults:', parsed.error.issues)
}
export const env = parsed.success
  ? parsed.data
  : { VITE_API_BASE_URL: '/api', VITE_DEV_ADMIN_ENABLED: false }
