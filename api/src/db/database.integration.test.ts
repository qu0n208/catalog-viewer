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

  it('commits definition save and value rewrites together, or neither', async () => {
    const id = `test-atomic-${Date.now()}`
    await database.records.create({
      id,
      recordType: 'parent',
      parentId: null,
      values: { name: '店A', genre: 'curry' },
      createdBy: 'test',
    })
    const before = await database.definitions.getLatest()
    const expected = before?.version ?? 0
    const document = defaultDefinitionDocument()
    document.site.name = '原子性テスト'

    // Failure injected during the rewrite (unserializable values)
    // rolls the definition insert back with it.
    const circular: Record<string, unknown> = {}
    circular.self = circular
    await expect(
      database.definitions.saveWithRewrites(
        expected,
        document,
        [{ id, values: circular as never }],
        'test',
      ),
    ).rejects.toThrow()
    await expect(database.definitions.getLatest()).resolves.toMatchObject({
      version: expected,
    })
    await expect(database.records.getById(id)).resolves.toMatchObject({
      values: { name: '店A', genre: 'curry' },
    })

    // A stale expected version conflicts and applies no rewrites.
    await expect(
      database.definitions.saveWithRewrites(
        expected + 99,
        document,
        [{ id, values: { name: '店B' } }],
        'test',
      ),
    ).resolves.toBeNull()
    await expect(database.records.getById(id)).resolves.toMatchObject({
      values: { name: '店A', genre: 'curry' },
    })

    // Normal path: definition and rewrites reflect together.
    await expect(
      database.definitions.saveWithRewrites(
        expected,
        document,
        [{ id, values: { name: '店A' } }],
        'test',
      ),
    ).resolves.toBe(expected + 1)
    await expect(database.definitions.getLatest()).resolves.toMatchObject({
      version: expected + 1,
    })
    await expect(database.records.getById(id)).resolves.toMatchObject({
      values: { name: '店A' },
    })
  })

  it('creates, updates, transitions and lists records in JSONB', async () => {
    const id = `test-${Date.now()}`
    const created = await database.records.create({
      id,
      recordType: 'parent',
      parentId: null,
      values: { name: '店A', score: 4.5, tags: ['辛い'] },
      createdBy: 'test',
    })
    expect(created.status).toBe('draft')
    expect(created.values).toMatchObject({ name: '店A', score: 4.5 })

    const updated = await database.records.update(id, { name: '店B' }, 'test', created.version)
    expect(updated?.values).toEqual({ name: '店B' })

    const published = await database.records.updateStatus(id, 'published', 'test')
    expect(published?.status).toBe('published')
    const listed = await database.records.list({ status: 'published', limit: 100 })
    expect(listed.map((record) => record.id)).toContain(id)

    const deleted = await database.records.updateStatus(id, 'deleted', 'test')
    expect(deleted?.status).toBe('deleted')
    await expect(database.records.getById('missing-id')).resolves.toBeNull()
  })

  it('stores children under a parent and deletes them with the parent', async () => {
    const suffix = Date.now()
    const parentId = `test-parent-${suffix}`
    const childId = `test-child-${suffix}`
    await database.records.create({
      id: parentId,
      recordType: 'parent',
      parentId: null,
      values: { name: '親' },
      createdBy: 'test',
    })
    const child = await database.records.create({
      id: childId,
      recordType: 'child',
      parentId,
      values: { title: '子' },
      createdBy: 'test',
    })
    expect(child).toMatchObject({ recordType: 'child', parentId })
    const children = await database.records.list({ parentId })
    expect(children.map((record) => record.id)).toEqual([childId])
    await database.records.deleteWithChildren(parentId, 'test')
    await expect(database.records.getById(childId)).resolves.toMatchObject({
      status: 'deleted',
    })
    const history = await database.records.listHistory(childId)
    expect(history.length).toBeGreaterThanOrEqual(2)
    expect(history[0]?.status).toBe('deleted')
    // Recovering the parent brings the child back with it.
    await expect(database.records.recover(parentId, 'test')).resolves.toMatchObject({
      status: 'draft',
    })
    await expect(database.records.getById(childId)).resolves.toMatchObject({
      status: 'draft',
    })
    // A stale expected version conflicts instead of overwriting.
    const current = await database.records.getById(parentId)
    await expect(
      database.records.update(parentId, { name: '上書き' }, 'test', 1),
    ).resolves.toBe('conflict')
    expect(current?.version).toBeGreaterThan(1)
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

  it('invites, binds and revokes user sessions', async () => {
    const suffix = Date.now()
    const email = `editor-${suffix}@example.test`
    const invited = await database.users.upsertInvitation({
      id: `test-user-${suffix}`,
      email,
      role: 'editor',
      inviteExpiresAt: new Date(Date.now() + 60_000).toISOString(),
    })
    expect(invited.status).toBe('invited')
    const bound = await database.users.bindSubject(invited.id, `sub-${suffix}`)
    expect(bound?.status).toBe('active')
    await database.users.createSession(
      `hash-${suffix}`,
      invited.id,
      new Date(Date.now() + 60_000).toISOString(),
    )
    await expect(database.users.getSessionUser(`hash-${suffix}`)).resolves.toMatchObject({
      email,
    })
    await database.users.deleteSessionsForUser(invited.id)
    await expect(database.users.getSessionUser(`hash-${suffix}`)).resolves.toBeNull()
  })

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
        '0003_record_parent_child',
        '0004_record_history',
        '0005_users_sessions',
        '0006_record_search_indexes',
        '0007_audit_logs_and_session_idle',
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
