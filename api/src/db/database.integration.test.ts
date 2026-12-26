import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { defaultDefinitionDocument } from '../services/definition-schema.js'
import { createDatabase, type Database } from './client.js'
import { MIGRATION_LOCK_KEYS, runMigrations } from './migrations.js'

/**
 * Real-PostgreSQL integration tests. They run only when DATABASE_URL
 * points at a database whose name contains "test" (CI provides one via
 * a postgres service container); otherwise they are skipped so local
 * runs without a database keep working. The guard also prevents the
 * cleanup below from ever touching a non-test database.
 */
const databaseUrl = process.env.DATABASE_URL
const enabled =
  databaseUrl !== undefined && /test/i.test(new URL(databaseUrl).pathname)

describe.skipIf(!enabled)('database (real PostgreSQL)', () => {
  let database: Database

  beforeAll(async () => {
    database = createDatabase(databaseUrl as string)
    await database.migrate()
    // Idempotent: a second run must not fail or re-apply.
    await database.migrate()
  })

  afterAll(async () => {
    await database.close()
  })

  it('saves definitions as new versions and rejects stale saves', async () => {
    const latest = await database.definitions.getLatest()
    const expected = latest?.version ?? 0
    const document = defaultDefinitionDocument()
    document.site.name = '実DBテスト'
    const version = await database.definitions.save(expected, document, 'test')
    expect(version).toBe(expected + 1)
    // The same expected version loses the race.
    await expect(
      database.definitions.save(expected, document, 'test'),
    ).resolves.toBeNull()
    await expect(database.definitions.getLatest()).resolves.toMatchObject({
      version: expected + 1,
    })
  })

  it('creates, updates, transitions and lists records in JSONB', async () => {
    const id = `test-${Date.now()}`
    const created = await database.records.create({
      id,
      values: { name: '店A', score: 4.5, tags: ['辛い'] },
      createdBy: 'test',
    })
    expect(created.status).toBe('draft')
    expect(created.values).toMatchObject({ name: '店A', score: 4.5 })

    const updated = await database.records.update(id, { name: '店B' })
    expect(updated?.values).toEqual({ name: '店B' })

    const published = await database.records.updateStatus(id, 'published')
    expect(published?.status).toBe('published')
    const listed = await database.records.list('published', 100)
    expect(listed.map((record) => record.id)).toContain(id)

    const deleted = await database.records.updateStatus(id, 'deleted')
    expect(deleted?.status).toBe('deleted')
    await expect(database.records.getById('missing-id')).resolves.toBeNull()
  })

  // Migration tests run in a throwaway schema so they can start from an
  // unmigrated state without touching the shared test tables.
  async function withMigrationSchema(
    run: (pool: Pool, schema: string) => Promise<void>,
  ): Promise<void> {
    const schema = `mig_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`
    const admin = new Pool({ connectionString: databaseUrl as string })
    const pool = new Pool({
      connectionString: databaseUrl as string,
      options: `-c search_path=${schema}`,
    })
    try {
      await admin.query(`CREATE SCHEMA "${schema}"`)
      await run(pool, schema)
    } finally {
      await pool.end()
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
      await admin.end()
    }
  }

  it('serializes concurrent migration runs without double-applying', async () => {
    await withMigrationSchema(async (pool, schema) => {
      const other = new Pool({
        connectionString: databaseUrl as string,
        options: `-c search_path=${schema}`,
      })
      try {
        await Promise.all([runMigrations(pool), runMigrations(other)])
      } finally {
        await other.end()
      }
      const applied = await pool.query<{ id: string }>(
        'SELECT id FROM schema_migrations ORDER BY id',
      )
      expect(applied.rows.map((row) => row.id)).toEqual([
        '0001_metadata_definitions',
        '0002_records',
      ])
    })
  })

  it('rolls back a failed migration and keeps earlier ones applied', async () => {
    await withMigrationSchema(async (pool) => {
      await expect(
        runMigrations(pool, {
          migrations: [
            { id: '0001_ok', sql: 'CREATE TABLE kept (id integer)' },
            {
              id: '0002_bad',
              sql: 'CREATE TABLE rolled_back (id integer); SELECT * FROM missing_table',
            },
          ],
        }),
      ).rejects.toThrow('migration 0002_bad failed')

      const tables = await pool.query<{ tablename: string }>(
        `SELECT tablename FROM pg_tables
          WHERE schemaname = current_schema() ORDER BY tablename`,
      )
      expect(tables.rows.map((row) => row.tablename)).toEqual([
        'kept',
        'schema_migrations',
      ])
      const applied = await pool.query<{ id: string }>(
        'SELECT id FROM schema_migrations ORDER BY id',
      )
      expect(applied.rows.map((row) => row.id)).toEqual(['0001_ok'])
    })
  })

  it('fails instead of waiting forever when the migration lock is held', async () => {
    await withMigrationSchema(async (pool) => {
      const holder = new Pool({ connectionString: databaseUrl as string })
      const client = await holder.connect()
      try {
        await client.query('SELECT pg_advisory_lock($1, $2)', [
          ...MIGRATION_LOCK_KEYS,
        ])
        await expect(
          runMigrations(pool, { lockTimeoutMs: 300 }),
        ).rejects.toThrow('timed out')
      } finally {
        await client
          .query('SELECT pg_advisory_unlock($1, $2)', [...MIGRATION_LOCK_KEYS])
          .catch(() => undefined)
        client.release()
        await holder.end()
      }
    })
  })
})
