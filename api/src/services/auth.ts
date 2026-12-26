/**
 * Actor resolution boundary. The real mechanism (OIDC identity plus
 * in-app invitation/role management) replaces `resolveActor` later;
 * services only depend on the resolved actor and per-operation checks.
 *
 * Until then, a fixed development administrator exists only when
 * explicitly enabled by environment variable outside production, and
 * only for requests carrying the development header. Enabling it in
 * production is rejected at startup (see config.ts).
 */
export interface Actor {
  id: string
  role: 'admin' | 'editor'
}

export interface AuthConfig {
  devAdminEnabled: boolean
  nodeEnv: string
}

export const DEV_ADMIN_HEADER = 'x-dev-admin'

export function resolveActor(
  config: AuthConfig,
  headers: { get(name: string): string | null },
): Actor | null {
  if (
    config.devAdminEnabled &&
    config.nodeEnv !== 'production' &&
    headers.get(DEV_ADMIN_HEADER) === '1'
  ) {
    return { id: 'dev-admin', role: 'admin' }
  }
  return null
}

export function requireAdmin(actor: Actor | null): actor is Actor {
  return actor !== null && actor.role === 'admin'
}
