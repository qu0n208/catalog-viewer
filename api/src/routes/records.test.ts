import { describe, expect, it } from 'vitest'
import { createApp, type AppDependencies } from '../app.js'
import type { DefinitionRepository } from '../db/definitions.js'
import type { RecordRepository, StoredRecord } from '../db/records.js'
import {
  defaultDefinitionDocument,
  type DefinitionDocument,
} from '../services/definition-schema.js'
import { validateRecordValues } from '../services/record-validation.js'

function sampleDocument(): DefinitionDocument {
  const document = defaultDefinitionDocument()
  document.recordTypes.parent = {
    label: '店舗',
    fields: [
      {
        id: 'name',
        label: '店名',
        type: 'string',
        required: true,
        visibleToViewer: true,
        order: 0,
        maxLength: 100,
      },
      {
        id: 'score',
        label: '評価',
        type: 'number',
        required: false,
        visibleToViewer: true,
        order: 1,
        min: 0,
        max: 5,
        decimalPlaces: 1,
      },
      {
        id: 'genre',
        label: 'ジャンル',
        type: 'choice',
        required: false,
        visibleToViewer: true,
        order: 2,
        options: [{ id: 'curry', label: 'カレー' }],
      },
      {
        id: 'tags',
        label: 'タグ',
        type: 'tags',
        required: false,
        visibleToViewer: true,
        order: 3,
      },
    ],
  }
  return document
}

/** In-memory repositories with the same semantics as the SQL ones. */
function createTestApp() {
  const document = sampleDocument()
  const definitions: DefinitionRepository = {
    getLatest: async () => ({ version: 1, document }),
    save: async () => null,
  }
  const stored = new Map<string, StoredRecord>()
  const records: RecordRepository = {
    async create(record) {
      const now = new Date().toISOString()
      const created: StoredRecord = {
        ...record,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
      }
      stored.set(created.id, created)
      return created
    },
    async getById(id) {
      return stored.get(id) ?? null
    },
    async update(id, values) {
      const existing = stored.get(id)
      if (!existing) return null
      const updated = { ...existing, values, updatedAt: new Date().toISOString() }
      stored.set(id, updated)
      return updated
    },
    async list(status) {
      return [...stored.values()].filter((record) => !status || record.status === status)
    },
  }
  const deps: AppDependencies = {
    checkDatabase: async () => {},
    checkStorage: async () => {},
    definitions,
    records,
    auth: { devAdminEnabled: true, nodeEnv: 'test' },
  }
  return createApp(deps)
}

const adminHeaders = { 'content-type': 'application/json', 'x-dev-admin': '1' }

describe('record routes', () => {
  it('creates a draft record matching the definition and edits it', async () => {
    const app = createTestApp()
    const createRes = await app.request('/records', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        values: { name: '店A', score: 4.5, genre: 'curry', tags: ['辛い'] },
      }),
    })
    expect(createRes.status).toBe(201)
    const created = (await createRes.json()) as StoredRecord
    expect(created.status).toBe('draft')
    expect(created.createdBy).toBe('dev-admin')
    expect(created.values).toMatchObject({ name: '店A', score: 4.5 })

    const updateRes = await app.request(`/records/${created.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ values: { name: '店B', score: 3 } }),
    })
    expect(updateRes.status).toBe(200)
    await expect(updateRes.json()).resolves.toMatchObject({
      status: 'draft',
      values: { name: '店B', score: 3 },
    })

    const listRes = await app.request('/records?status=draft', { headers: adminHeaders })
    expect(listRes.status).toBe(200)
    const list = (await listRes.json()) as { records: StoredRecord[] }
    expect(list.records.map((record) => record.id)).toEqual([created.id])

    const publishedRes = await app.request('/records?status=published', {
      headers: adminHeaders,
    })
    const published = (await publishedRes.json()) as { records: StoredRecord[] }
    expect(published.records).toEqual([])
  })

  it('allows drafts missing required fields', async () => {
    const app = createTestApp()
    const res = await app.request('/records', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ values: { score: 2 } }),
    })
    expect(res.status).toBe(201)
  })

  it('rejects type, range, choice and unknown-field violations', async () => {
    const app = createTestApp()
    const cases: Record<string, unknown>[] = [
      { name: 123 },
      { name: 'x'.repeat(101) },
      { score: 6 },
      { score: 1.25 },
      { genre: 'ramen' },
      { tags: [''] },
      { unknown: 'value' },
    ]
    for (const values of cases) {
      const res = await app.request('/records', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ values }),
      })
      expect(res.status).toBe(400)
      const body = (await res.json()) as { issues: { fieldId: string }[] }
      expect(body.issues.length).toBeGreaterThan(0)
    }
  })

  it('requires authentication and returns 404 for missing records', async () => {
    const app = createTestApp()
    const noAuth = await app.request('/records', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ values: {} }),
    })
    expect(noAuth.status).toBe(401)

    const missing = await app.request('/records/missing-id', { headers: adminHeaders })
    expect(missing.status).toBe(404)
  })
})

describe('validateRecordValues', () => {
  it('reports unknown fields separately from type errors', () => {
    const fields = sampleDocument().recordTypes.parent.fields
    const issues = validateRecordValues(fields, { removed: 'x', score: 'high' })
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fieldId: 'removed', code: 'unknown_field' }),
        expect.objectContaining({ fieldId: 'score', code: 'invalid_type' }),
      ]),
    )
  })
})
