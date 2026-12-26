import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { defaultDefinitionDocument } from '../services/definition-schema.js'
import { createDatabase, type Database } from './client.js'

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
})
