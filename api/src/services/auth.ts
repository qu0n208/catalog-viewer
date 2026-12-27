import type { Role, StoredUser, UserRepository } from '../db/users.js'

/**
 * Actor resolution: an opaque session cookie issued after OIDC login,
 * resolved against the in-app user table on every request so that
 * disabling a user revokes access immediately. The fixed development
 * administrator remains available only when explicitly enabled by
 * environment variable outside production (rejected at startup in
 * production, see config.ts).
 */
export interface Actor {
  id: string
  role: Role
  email?: string
}

export interface OidcConfig {
  issuerUrl: string
  clientId: string
  clientSecret?: string
  redirectUri: string
}

export interface AuthConfig {
  devAdminEnabled: boolean
  nodeEnv: string
  oidc?: OidcConfig
  initialAdminEmail?: string
  /** Injectable for tests; defaults to the global fetch. */
  fetchFn?: typeof fetch
}

export const DEV_ADMIN_HEADER = 'x-dev-admin'
export const SESSION_COOKIE = 'catalog_session'
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
/** Sessions also expire after this much inactivity (absolute cap above). */
export const SESSION_IDLE_TTL_MS = 24 * 60 * 60 * 1000
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const LOGIN_STATE_TTL_MS = 10 * 60 * 1000

export function randomToken(bytes = 32): string {
  const buffer = new Uint8Array(bytes)
  crypto.getRandomValues(buffer)
  return Buffer.from(buffer).toString('base64url')
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Buffer.from(digest).toString('hex')
}

export function sessionCookie(token: string, config: AuthConfig): string {
  const secure = config.nodeEnv === 'production' ? '; Secure' : ''
  const maxAge = Math.floor(SESSION_TTL_MS / 1000)
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`
}

export function clearSessionCookie(config: AuthConfig): string {
  const secure = config.nodeEnv === 'production' ? '; Secure' : ''
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
}

export function cookieValue(
  headers: { get(name: string): string | null },
  name: string,
): string | null {
  const header = headers.get('cookie')
  if (!header) return null
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return rest.join('=') || null
  }
  return null
}

export function actorFromUser(user: StoredUser): Actor {
  return { id: user.id, role: user.role, email: user.email }
}

export async function resolveActor(
  config: AuthConfig,
  users: UserRepository,
  headers: { get(name: string): string | null },
): Promise<Actor | null> {
  if (
    config.devAdminEnabled &&
    config.nodeEnv !== 'production' &&
    headers.get(DEV_ADMIN_HEADER) === '1'
  ) {
    return { id: 'dev-admin', role: 'admin' }
  }
  const token = cookieValue(headers, SESSION_COOKIE)
  if (!token) return null
  const user = await users.getSessionUser(await sha256Hex(token))
  return user ? actorFromUser(user) : null
}

export function requireAdmin(actor: Actor | null): actor is Actor {
  return actor !== null && actor.role === 'admin'
}
