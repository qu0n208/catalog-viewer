import type { Pool } from 'pg'

interface Migration {
  id: string
  sql: string
}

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
]

export async function runMigrations(pool: Pool): Promise<void> {
  await pool.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       id text PRIMARY KEY,
       applied_at timestamptz NOT NULL DEFAULT now()
     )`,
  )
  for (const migration of migrations) {
    const applied = await pool.query('SELECT id FROM schema_migrations WHERE id = $1', [
      migration.id,
    ])
    if (applied.rows.length > 0) continue
    await pool.query('BEGIN')
    try {
      await pool.query(migration.sql)
      await pool.query('INSERT INTO schema_migrations (id) VALUES ($1)', [migration.id])
      await pool.query('COMMIT')
    } catch (error) {
      await pool.query('ROLLBACK')
      throw error
    }
  }
}
