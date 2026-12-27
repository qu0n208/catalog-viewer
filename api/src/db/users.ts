import type { Pool } from 'pg'

export type Role = 'admin' | 'editor'
export type UserStatus = 'invited' | 'active' | 'disabled'

export interface StoredUser {
  id: string
  email: string
  role: Role
  status: UserStatus
  oidcSubject: string | null
  inviteExpiresAt: string | null
  createdAt: string
  updatedAt: string
}

export interface LoginState {
  nonce: string
  codeVerifier: string
  returnTo: string
  expiresAt: string
}

export interface UserRepository {
  list(): Promise<StoredUser[]>
  getById(id: string): Promise<StoredUser | null>
  getByEmail(email: string): Promise<StoredUser | null>
  getBySubject(subject: string): Promise<StoredUser | null>
  upsertInvitation(user: {
    id: string
    email: string
    role: Role
    inviteExpiresAt: string
  }): Promise<StoredUser>
  createInitialAdmin(user: { id: string; email: string; subject: string }): Promise<StoredUser>
  bindSubject(id: string, subject: string): Promise<StoredUser | null>
  update(id: string, patch: { role?: Role; status?: UserStatus }): Promise<StoredUser | null>
  countActiveAdmins(): Promise<number>
  createSession(tokenHash: string, userId: string, expiresAt: string): Promise<void>
  getSessionUser(tokenHash: string): Promise<StoredUser | null>
  deleteSession(tokenHash: string): Promise<void>
  deleteSessionsForUser(userId: string): Promise<void>
  createLoginState(stateHash: string, state: LoginState): Promise<void>
  consumeLoginState(stateHash: string): Promise<LoginState | null>
}

interface UserRow {
  id: string
  email: string
  role: Role
  status: UserStatus
  oidc_subject: string | null
  invite_expires_at: Date | string | null
  created_at: Date | string
  updated_at: Date | string
}

const columns =
  'id, email, role, status, oidc_subject, invite_expires_at, created_at, updated_at'

function toUser(row: UserRow): StoredUser {
  const iso = (value: Date | string | null) =>
    value === null ? null : new Date(value).toISOString()
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    status: row.status,
    oidcSubject: row.oidc_subject,
    inviteExpiresAt: iso(row.invite_expires_at),
    createdAt: iso(row.created_at) as string,
    updatedAt: iso(row.updated_at) as string,
  }
}

export function createUserRepository(pool: Pool): UserRepository {
  const one = async (sql: string, params: unknown[]) => {
    const result = await pool.query<UserRow>(sql, params)
    const row = result.rows[0]
    return row ? toUser(row) : null
  }
  return {
    async list() {
      const result = await pool.query<UserRow>(
        `SELECT ${columns} FROM users ORDER BY created_at, email`,
      )
      return result.rows.map(toUser)
    },
    getById: (id) => one(`SELECT ${columns} FROM users WHERE id = $1`, [id]),
    getByEmail: (email) =>
      one(`SELECT ${columns} FROM users WHERE lower(email) = lower($1)`, [email]),
    getBySubject: (subject) =>
      one(`SELECT ${columns} FROM users WHERE oidc_subject = $1`, [subject]),
    async upsertInvitation(user) {
      const result = await pool.query<UserRow>(
        `INSERT INTO users (id, email, role, status, invite_expires_at)
         VALUES ($1, $2, $3, 'invited', $4)
         ON CONFLICT (lower(email)) DO UPDATE
           SET role = EXCLUDED.role,
               status = CASE WHEN users.status = 'active' THEN 'active' ELSE 'invited' END,
               invite_expires_at = EXCLUDED.invite_expires_at,
               updated_at = now()
         RETURNING ${columns}`,
        [user.id, user.email, user.role, user.inviteExpiresAt],
      )
      return toUser(result.rows[0] as UserRow)
    },
    async createInitialAdmin(user) {
      const result = await pool.query<UserRow>(
        `INSERT INTO users (id, email, role, status, oidc_subject)
         VALUES ($1, $2, 'admin', 'active', $3)
         ON CONFLICT (lower(email)) DO UPDATE
           SET role = 'admin', status = 'active',
               oidc_subject = COALESCE(users.oidc_subject, EXCLUDED.oidc_subject),
               updated_at = now()
         RETURNING ${columns}`,
        [user.id, user.email, user.subject],
      )
      return toUser(result.rows[0] as UserRow)
    },
    bindSubject: (id, subject) =>
      one(
        `UPDATE users SET oidc_subject = $2, status = 'active',
           invite_expires_at = NULL, updated_at = now()
         WHERE id = $1 AND (oidc_subject IS NULL OR oidc_subject = $2)
         RETURNING ${columns}`,
        [id, subject],
      ),
    update: (id, patch) =>
      one(
        `UPDATE users SET role = COALESCE($2, role),
           status = COALESCE($3, status), updated_at = now()
         WHERE id = $1 RETURNING ${columns}`,
        [id, patch.role ?? null, patch.status ?? null],
      ),
    async countActiveAdmins() {
      const result = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM users
         WHERE role = 'admin' AND status = 'active'`,
      )
      return Number(result.rows[0]?.count ?? 0)
    },
    async createSession(tokenHash, userId, expiresAt) {
      await pool.query(
        'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
        [tokenHash, userId, expiresAt],
      )
    },
    async getSessionUser(tokenHash) {
      // Absolute expiry (7 days) and idle expiry (24 hours without
      // use) both apply; a valid session's last_seen_at is refreshed
      // at most every five minutes to avoid a write per request.
      const touched = await pool.query<{ user_id: string }>(
        `UPDATE sessions
            SET last_seen_at = CASE
                  WHEN last_seen_at < now() - interval '5 minutes'
                  THEN now() ELSE last_seen_at END
          WHERE token_hash = $1 AND expires_at > now()
            AND last_seen_at > now() - interval '24 hours'
          RETURNING user_id`,
        [tokenHash],
      )
      const userId = touched.rows[0]?.user_id
      if (!userId) return null
      return one(
        `SELECT ${columns} FROM users WHERE id = $1 AND status = 'active'`,
        [userId],
      )
    },
    async deleteSession(tokenHash) {
      await pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash])
    },
    async deleteSessionsForUser(userId) {
      await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId])
    },
    async createLoginState(stateHash, state) {
      await pool.query(
        `INSERT INTO oidc_login_states
           (state_hash, nonce, code_verifier, return_to, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [stateHash, state.nonce, state.codeVerifier, state.returnTo, state.expiresAt],
      )
    },
    async consumeLoginState(stateHash) {
      const result = await pool.query<{
        nonce: string
        code_verifier: string
        return_to: string
        expires_at: Date | string
      }>(
        `DELETE FROM oidc_login_states WHERE state_hash = $1
         RETURNING nonce, code_verifier, return_to, expires_at`,
        [stateHash],
      )
      const row = result.rows[0]
      if (!row) return null
      return {
        nonce: row.nonce,
        codeVerifier: row.code_verifier,
        returnTo: row.return_to,
        expiresAt: new Date(row.expires_at).toISOString(),
      }
    },
  }
}
