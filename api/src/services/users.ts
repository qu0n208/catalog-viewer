import type { Role, StoredUser, UserRepository } from '../db/users.js'
import {
  INVITE_TTL_MS,
  SESSION_TTL_MS,
  randomToken,
  requireAdmin,
  sha256Hex,
  type Actor,
  type AuthConfig,
} from './auth.js'
import type { OidcIdentity } from './oidc.js'

export interface UserDependencies {
  users: UserRepository
}

export type UserResult =
  | { kind: 'ok'; user: StoredUser }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'not_found' }
  | { kind: 'conflict'; message: string }

export async function inviteUser(
  deps: UserDependencies,
  actor: Actor | null,
  email: string,
  role: Role,
): Promise<UserResult> {
  if (!actor) return { kind: 'unauthenticated' }
  if (!requireAdmin(actor)) return { kind: 'forbidden' }
  const normalized = email.trim().toLowerCase()
  const existing = await deps.users.getByEmail(normalized)
  if (existing?.status === 'disabled') {
    return { kind: 'conflict', message: 'This user is disabled; re-enable them instead' }
  }
  const user = await deps.users.upsertInvitation({
    id: existing?.id ?? crypto.randomUUID(),
    email: normalized,
    role,
    inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString(),
  })
  return { kind: 'ok', user }
}

export async function listUsers(
  deps: UserDependencies,
  actor: Actor | null,
): Promise<{ kind: 'ok'; users: StoredUser[] } | { kind: 'unauthenticated' } | { kind: 'forbidden' }> {
  if (!actor) return { kind: 'unauthenticated' }
  if (!requireAdmin(actor)) return { kind: 'forbidden' }
  return { kind: 'ok', users: await deps.users.list() }
}

export async function updateUser(
  deps: UserDependencies,
  actor: Actor | null,
  id: string,
  patch: { role?: Role; disabled?: boolean },
): Promise<UserResult> {
  if (!actor) return { kind: 'unauthenticated' }
  if (!requireAdmin(actor)) return { kind: 'forbidden' }
  const target = await deps.users.getById(id)
  if (!target) return { kind: 'not_found' }
  const demoting = patch.role !== undefined && patch.role !== 'admin' && target.role === 'admin'
  const disabling = patch.disabled === true && target.status === 'active'
  if (
    (demoting || disabling) &&
    target.role === 'admin' &&
    target.status === 'active' &&
    (await deps.users.countActiveAdmins()) <= 1
  ) {
    return { kind: 'conflict', message: 'The last administrator cannot be demoted or disabled' }
  }
  const user = await deps.users.update(id, {
    role: patch.role,
    status:
      patch.disabled === undefined
        ? undefined
        : patch.disabled
          ? 'disabled'
          : target.oidcSubject
            ? 'active'
            : 'invited',
  })
  if (!user) return { kind: 'not_found' }
  // Disabling revokes existing sessions immediately.
  if (patch.disabled === true) await deps.users.deleteSessionsForUser(id)
  return { kind: 'ok', user }
}

/**
 * Binds an OIDC identity to an invited user (or the configured initial
 * administrator). Uninvited identities get no user and no session.
 */
export async function bindIdentity(
  deps: UserDependencies,
  config: AuthConfig,
  identity: OidcIdentity,
): Promise<StoredUser | null> {
  const bySubject = await deps.users.getBySubject(identity.subject)
  if (bySubject) return bySubject.status === 'active' ? bySubject : null
  if (
    config.initialAdminEmail &&
    identity.email === config.initialAdminEmail.trim().toLowerCase()
  ) {
    return deps.users.createInitialAdmin({
      id: crypto.randomUUID(),
      email: identity.email,
      subject: identity.subject,
    })
  }
  const invited = await deps.users.getByEmail(identity.email)
  if (!invited || invited.status !== 'invited') return null
  if (invited.inviteExpiresAt && new Date(invited.inviteExpiresAt).getTime() <= Date.now()) {
    return null
  }
  return deps.users.bindSubject(invited.id, identity.subject)
}

export async function createSession(
  deps: UserDependencies,
  userId: string,
): Promise<string> {
  const token = randomToken()
  await deps.users.createSession(
    await sha256Hex(token),
    userId,
    new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  )
  return token
}
