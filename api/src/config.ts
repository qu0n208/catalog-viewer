import { z } from 'zod'

const optionalEnv = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional())

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Fixed development administrator (see services/auth.ts). Only takes
  // effect outside production; enabling it in production fails startup.
  DEV_ADMIN_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  API_HOST: z.string().min(1).default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url(),
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  // Generic OIDC IdP (all-or-none except the secret, which public
  // clients using PKCE may omit). Swapping IdPs is configuration only.
  OIDC_ISSUER_URL: optionalEnv(z.url()),
  OIDC_CLIENT_ID: optionalEnv(z.string().min(1)),
  OIDC_CLIENT_SECRET: optionalEnv(z.string().min(1)),
  OIDC_REDIRECT_URI: optionalEnv(z.url()),
  INITIAL_ADMIN_EMAIL: optionalEnv(z.email()),
})

export type ApiConfig = z.infer<typeof envSchema>

export function parseEnv(env: Record<string, string | undefined>): ApiConfig {
  const result = envSchema.safeParse(env)
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.') || '(root)'))]
    throw new Error(`Invalid or missing environment variables: ${names.join(', ')}`)
  }
  if (result.data.NODE_ENV === 'production' && result.data.DEV_ADMIN_ENABLED) {
    throw new Error('Invalid or missing environment variables: DEV_ADMIN_ENABLED')
  }
  const oidc = [
    result.data.OIDC_ISSUER_URL,
    result.data.OIDC_CLIENT_ID,
    result.data.OIDC_REDIRECT_URI,
  ]
  if (oidc.some(Boolean) && !oidc.every(Boolean)) {
    throw new Error(
      'Invalid or missing environment variables: OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_REDIRECT_URI',
    )
  }
  return result.data
}
