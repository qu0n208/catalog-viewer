import type { Pool, PoolClient } from 'pg'

export interface Migration {
  id: string
  sql: string
}

export interface RunMigrationsOptions {
  /** Overrides the built-in migration list. Used by integration tests. */
  migrations?: Migration[]
  /** How long to wait for the migration advisory lock before failing. */
  lockTimeoutMs?: number
}

/**
 * Advisory lock key serializing migration runs across API instances.
 * Two int32 keys keep this lock in its own namespace.
 */
export const MIGRATION_LOCK_KEYS = [727_001, 28] as const

const DEFAULT_LOCK_TIMEOUT_MS = 60_000
const LOCK_POLL_INTERVAL_MS = 100

/**
 * Applied migrations are recorded in `schema_migrations` and never
 * edited afterwards; schema changes are new entries appended here.
 * Each migration runs in its own transaction at API startup.
 */
const migrations: Migration[] = [
  {
    id: '0001_metadata_definitions',
    sql: `
      CREATE TABLE metadata_definitions (
        version integer PRIMARY KEY,
        document jsonb NOT NULL,
        created_by text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `,
  },
  {
    id: '0002_records',
    sql: `
      CREATE TABLE records (
        id text PRIMARY KEY,
        status text NOT NULL CHECK (status IN ('draft', 'published', 'unpublished', 'deleted')),
        values jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX records_status_updated_at_idx ON records (status, updated_at DESC)
    `,
  },
  {
    id: '0003_record_parent_child',
    sql: `
      ALTER TABLE records
        ADD COLUMN record_type text NOT NULL DEFAULT 'parent'
          CHECK (record_type IN ('parent', 'child')),
        ADD COLUMN parent_id text REFERENCES records (id),
        ADD CONSTRAINT records_parent_child_shape CHECK (
          (record_type = 'parent' AND parent_id IS NULL)
          OR (record_type = 'child' AND parent_id IS NOT NULL)
        );
      CREATE INDEX records_parent_id_status_idx ON records (parent_id, status)
    `,
  },
  {
    id: '0004_record_history',
    sql: `
      ALTER TABLE records ADD COLUMN version integer NOT NULL DEFAULT 1;
      CREATE TABLE record_history (
        record_id text NOT NULL REFERENCES records (id),
        version integer NOT NULL,
        record_type text NOT NULL CHECK (record_type IN ('parent', 'child')),
        parent_id text REFERENCES records (id),
        status text NOT NULL CHECK (status IN ('draft', 'published', 'unpublished', 'deleted')),
        values jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_by text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (record_id, version)
      );
      INSERT INTO record_history
        (record_id, version, record_type, parent_id, status, values, created_by, created_at)
      SELECT id, version, record_type, parent_id, status, values, created_by, updated_at
      FROM records
    `,
  },
  {
    id: '0005_users_sessions',
    sql: `
      CREATE TABLE users (
        id text PRIMARY KEY,
        email text NOT NULL,
        role text NOT NULL CHECK (role IN ('admin', 'editor')),
        status text NOT NULL CHECK (status IN ('invited', 'active', 'disabled')),
        oidc_subject text UNIQUE,
        invite_expires_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX users_email_lower_idx ON users (lower(email));
      CREATE TABLE sessions (
        token_hash text PRIMARY KEY,
        user_id text NOT NULL REFERENCES users (id),
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX sessions_user_id_idx ON sessions (user_id);
      CREATE TABLE oidc_login_states (
        state_hash text PRIMARY KEY,
        nonce text NOT NULL,
        code_verifier text NOT NULL,
        return_to text NOT NULL,
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `,
  },
  {
    id: '0006_record_search_indexes',
    sql: `
      CREATE INDEX records_public_list_idx
        ON records (status, record_type, updated_at DESC);
      CREATE INDEX records_values_gin_idx
        ON records USING gin (values jsonb_path_ops)
    `,
  },
  {
    id: '0007_audit_logs_and_session_idle',
    sql: `
      ALTER TABLE sessions
        ADD COLUMN last_seen_at timestamptz NOT NULL DEFAULT now();
      CREATE TABLE audit_logs (
        id text PRIMARY KEY,
        actor_id text,
        action text NOT NULL,
        target_type text NOT NULL,
        target_id text,
        outcome text NOT NULL CHECK (outcome IN ('success', 'failure')),
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX audit_logs_created_at_idx ON audit_logs (created_at)
    `,
  },
]

async function acquireMigrationLock(
  client: PoolClient,
  lockTimeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + lockTimeoutMs
  for (;;) {
    const result = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock($1, $2) AS locked',
      [...MIGRATION_LOCK_KEYS],
    )
    if (result.rows[0]?.locked) return
    if (Date.now() >= deadline) {
      throw new Error(
        `timed out after ${lockTimeoutMs}ms waiting for the migration lock`,
      )
    }
    await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_INTERVAL_MS))
  }
}

async function applyMigration(
  client: PoolClient,
  migration: Migration,
): Promise<void> {
  await client.query('BEGIN')
  try {
    const applied = await client.query(
      'SELECT id FROM schema_migrations WHERE id = $1',
      [migration.id],
    )
    if (applied.rows.length === 0) {
      await client.query(migration.sql)
      await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [
        migration.id,
      ])
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw new Error(`migration ${migration.id} failed`, { cause: error })
  }
}

/**
 * Runs pending migrations on a single pooled connection so that each
 * BEGIN/COMMIT/ROLLBACK pair stays on the same session, and holds a
 * session advisory lock for the whole run so concurrently starting API
 * instances apply migrations one at a time instead of racing. Waiting
 * for the lock is bounded: on timeout this rejects and the caller
 * (API startup) fails instead of waiting silently forever. A failed
 * migration is rolled back, leaving previously applied migrations and
 * existing data untouched.
 */
export async function runMigrations(
  pool: Pool,
  options: RunMigrationsOptions = {},
): Promise<void> {
  const client = await pool.connect()
  let locked = false
  let failure: unknown
  try {
    await acquireMigrationLock(
      client,
      options.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS,
    )
    locked = true
    await client.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         id text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    )
    for (const migration of options.migrations ?? migrations) {
      await applyMigration(client, migration)
    }
  } catch (error) {
    failure = error
    throw error
  } finally {
    if (locked) {
      await client
        .query('SELECT pg_advisory_unlock($1, $2)', [...MIGRATION_LOCK_KEYS])
        .catch(() => undefined)
    }
    // Destroy the connection after a failure so a session left in an
    // unknown transaction state is never returned to the pool.
    client.release(failure instanceof Error ? failure : undefined)
  }
}
