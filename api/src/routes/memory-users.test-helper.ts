import type { LoginState, StoredUser, UserRepository } from '../db/users.js'

/** In-memory user repository with the same semantics as the SQL one. */
export function createMemoryUserRepository(): UserRepository & {
  stored: StoredUser[]
  sessions: Map<string, { userId: string; expiresAt: string; lastSeenAt: string }>
} {
  const stored: StoredUser[] = []
  const sessions = new Map<string, { userId: string; expiresAt: string; lastSeenAt: string }>()
  const loginStates = new Map<string, LoginState>()
  const now = () => new Date().toISOString()
  const find = (predicate: (user: StoredUser) => boolean) =>
    stored.find(predicate) ?? null
  return {
    stored,
    sessions,
    async list() {
      return [...stored]
    },
    async getById(id) {
      return find((user) => user.id === id)
    },
    async getByEmail(email) {
      return find((user) => user.email.toLowerCase() === email.toLowerCase())
    },
    async getBySubject(subject) {
      return find((user) => user.oidcSubject === subject)
    },
    async upsertInvitation(input) {
      const existing = find((user) => user.email.toLowerCase() === input.email.toLowerCase())
      if (existing) {
        existing.role = input.role
        if (existing.status !== 'active') existing.status = 'invited'
        existing.inviteExpiresAt = input.inviteExpiresAt
        existing.updatedAt = now()
        return existing
      }
      const user: StoredUser = {
        id: input.id,
        email: input.email,
        role: input.role,
        status: 'invited',
        oidcSubject: null,
        inviteExpiresAt: input.inviteExpiresAt,
        createdAt: now(),
        updatedAt: now(),
      }
      stored.push(user)
      return user
    },
    async createInitialAdmin(input) {
      const existing = find((user) => user.email.toLowerCase() === input.email.toLowerCase())
      if (existing) {
        existing.role = 'admin'
        existing.status = 'active'
        existing.oidcSubject ??= input.subject
        existing.updatedAt = now()
        return existing
      }
      const user: StoredUser = {
        id: input.id,
        email: input.email,
        role: 'admin',
        status: 'active',
        oidcSubject: input.subject,
        inviteExpiresAt: null,
        createdAt: now(),
        updatedAt: now(),
      }
      stored.push(user)
      return user
    },
    async bindSubject(id, subject) {
      const user = find((candidate) => candidate.id === id)
      if (!user || (user.oidcSubject && user.oidcSubject !== subject)) return null
      user.oidcSubject = subject
      user.status = 'active'
      user.inviteExpiresAt = null
      user.updatedAt = now()
      return user
    },
    async update(id, patch) {
      const user = find((candidate) => candidate.id === id)
      if (!user) return null
      if (patch.role) user.role = patch.role
      if (patch.status) user.status = patch.status
      user.updatedAt = now()
      return user
    },
    async countActiveAdmins() {
      return stored.filter((user) => user.role === 'admin' && user.status === 'active').length
    },
    async createSession(tokenHash, userId, expiresAt) {
      sessions.set(tokenHash, { userId, expiresAt, lastSeenAt: now() })
    },
    async getSessionUser(tokenHash) {
      const session = sessions.get(tokenHash)
      if (!session || new Date(session.expiresAt).getTime() <= Date.now()) return null
      if (new Date(session.lastSeenAt).getTime() <= Date.now() - 24 * 60 * 60 * 1000) return null
      session.lastSeenAt = now()
      const user = find((candidate) => candidate.id === session.userId)
      return user?.status === 'active' ? user : null
    },
    async deleteSession(tokenHash) {
      sessions.delete(tokenHash)
    },
    async deleteSessionsForUser(userId) {
      for (const [hash, session] of sessions) {
        if (session.userId === userId) sessions.delete(hash)
      }
    },
    async createLoginState(stateHash, state) {
      loginStates.set(stateHash, state)
    },
    async consumeLoginState(stateHash) {
      const state = loginStates.get(stateHash) ?? null
      loginStates.delete(stateHash)
      return state
    },
  }
}
