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
      {
        id: 'internalNote',
        label: '内部メモ',
        type: 'string',
        required: false,
        visibleToViewer: false,
        order: 4,
      },
    ],
  }
  document.recordTypes.child = {
    label: 'レビュー',
    fields: [
      {
        id: 'title',
        label: '題名',
        type: 'string',
        required: true,
        visibleToViewer: true,
        order: 0,
      },
      {
        id: 'comment',
        label: 'コメント',
        type: 'string',
        required: false,
        visibleToViewer: true,
        order: 1,
      },
      {
        id: 'childInternal',
        label: '子内部メモ',
        type: 'string',
        required: false,
        visibleToViewer: false,
        order: 2,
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
    async updateStatus(id, status) {
      const existing = stored.get(id)
      if (!existing) return null
      const updated = { ...existing, status, updatedAt: new Date().toISOString() }
      stored.set(id, updated)
      return updated
    },
    async deleteWithChildren(id) {
      const existing = stored.get(id)
      if (!existing) return null
      for (const record of stored.values()) {
        if (record.id === id || record.parentId === id) {
          stored.set(record.id, { ...record, status: 'deleted' })
        }
      }
      return stored.get(id) ?? null
    },
    async list(options = {}) {
      const all = [...stored.values()]
        .filter((record) => !options.status || record.status === options.status)
        .filter((record) => !options.recordType || record.recordType === options.recordType)
        .filter((record) => !options.parentId || record.parentId === options.parentId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return options.limit === undefined ? all : all.slice(0, options.limit)
    },
  }
  const deps: AppDependencies = {
    checkDatabase: async () => {},
    checkStorage: async () => {},
    definitions,
    records,
    auth: { devAdminEnabled: true, nodeEnv: 'test' },
  }
  return Object.assign(createApp(deps), { document })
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

  it('publishes only after full re-validation and serves published records publicly', async () => {
    const app = createTestApp()
    const create = async (values: Record<string, unknown>) => {
      const res = await app.request('/records', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ values }),
      })
      return (await res.json()) as StoredRecord
    }
    const incomplete = await create({ score: 2 })
    const rejected = await app.request(`/records/${incomplete.id}/publish`, {
      method: 'POST',
      headers: adminHeaders,
    })
    expect(rejected.status).toBe(400)
    const rejectedBody = (await rejected.json()) as {
      issues: { fieldId: string; code: string }[]
    }
    expect(rejectedBody.issues).toContainEqual(
      expect.objectContaining({ fieldId: 'name', code: 'required' }),
    )

    const outOfRange = await create({ name: '店C', score: 5 })
    // Definition narrows after saving: publishing re-validates range.
    const scoreField = app.document.recordTypes.parent.fields.find(
      (field) => field.id === 'score',
    )
    if (scoreField) scoreField.max = 4
    const rangeRejected = await app.request(`/records/${outOfRange.id}/publish`, {
      method: 'POST',
      headers: adminHeaders,
    })
    expect(rangeRejected.status).toBe(400)
    const rangeBody = (await rangeRejected.json()) as {
      issues: { fieldId: string; code: string }[]
    }
    expect(rangeBody.issues).toContainEqual(
      expect.objectContaining({ fieldId: 'score', code: 'out_of_range' }),
    )
    if (scoreField) scoreField.max = 5

    const complete = await create({ name: '店A', score: 4.5, internalNote: 'secret' })
    await app.request(`/records/${complete.id}/publish`, {
      method: 'POST',
      headers: adminHeaders,
    })

    const publicList = await app.request('/public/records')
    expect(publicList.status).toBe(200)
    const list = (await publicList.json()) as {
      records: { id: string; values: Record<string, unknown> }[]
      fields: { id: string }[]
    }
    expect(list.records.map((record) => record.id)).toContain(complete.id)
    expect(list.records.map((record) => record.id)).not.toContain(incomplete.id)
    const publicComplete = list.records.find((record) => record.id === complete.id)
    expect(publicComplete?.values).not.toHaveProperty('internalNote')
    expect(list.fields.map((field) => field.id)).not.toContain('internalNote')

    const publicDetail = await app.request(`/public/records/${complete.id}`)
    expect(publicDetail.status).toBe(200)
    const draftDetail = await app.request(`/public/records/${incomplete.id}`)
    expect(draftDetail.status).toBe(404)

    // Editing a published record cannot empty a required field.
    const emptyRequired = await app.request(`/records/${complete.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ values: { score: 1 } }),
    })
    expect(emptyRequired.status).toBe(400)

    const unpublished = await app.request(`/records/${complete.id}/unpublish`, {
      method: 'POST',
      headers: adminHeaders,
    })
    expect(unpublished.status).toBe(200)
    expect((await app.request(`/public/records/${complete.id}`)).status).toBe(404)

    const deleted = await app.request(`/records/${complete.id}/delete`, {
      method: 'POST',
      headers: adminHeaders,
    })
    expect(deleted.status).toBe(200)
    await expect(deleted.json()).resolves.toMatchObject({ status: 'deleted' })
    expect((await app.request(`/public/records/${complete.id}`)).status).toBe(404)
    const republish = await app.request(`/records/${complete.id}/publish`, {
      method: 'POST',
      headers: adminHeaders,
    })
    expect(republish.status).toBe(409)
  })


  it('child records need a parent and are public only with a published parent', async () => {
    const app = createTestApp()
    const post = async (path: string, body?: unknown) =>
      app.request(path, {
        method: 'POST',
        headers: adminHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const parent = (await (
      await post('/records', { values: { name: '親店' } })
    ).json()) as StoredRecord
    expect(parent.recordType).toBe('parent')
    expect(parent.parentId).toBeNull()

    // Child without a parent, and with a missing parent, are rejected.
    expect(
      (await post('/records', { recordType: 'child', values: { title: '子' } })).status,
    ).toBe(400)
    expect(
      (
        await post('/records', {
          recordType: 'child',
          parentId: 'missing',
          values: { title: '子' },
        })
      ).status,
    ).toBe(400)

    const childRes = await post('/records', {
      recordType: 'child',
      parentId: parent.id,
      values: { title: 'レビュー1', childInternal: 'secret' },
    })
    expect(childRes.status).toBe(201)
    const child = (await childRes.json()) as StoredRecord
    expect(child).toMatchObject({ recordType: 'child', parentId: parent.id })

    // Edit + publish the child while the parent is still a draft:
    // neither the child detail nor the parent detail is public.
    const edited = await app.request(`/records/${child.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ values: { title: 'レビュー改', childInternal: 'secret' } }),
    })
    expect(edited.status).toBe(200)
    expect((await post(`/records/${child.id}/publish`)).status).toBe(200)
    expect((await app.request(`/public/records/${child.id}`)).status).toBe(404)
    expect((await app.request(`/public/records/${parent.id}`)).status).toBe(404)

    // Publishing the parent exposes both; the parent detail lists the
    // child and the child detail links back to the parent.
    expect((await post(`/records/${parent.id}/publish`)).status).toBe(200)
    const parentDetail = await app.request(`/public/records/${parent.id}`)
    expect(parentDetail.status).toBe(200)
    const parentBody = (await parentDetail.json()) as {
      children: { id: string; values: Record<string, unknown> }[]
    }
    expect(parentBody.children.map((record) => record.id)).toEqual([child.id])
    expect(parentBody.children[0]?.values).not.toHaveProperty('childInternal')

    const childDetail = await app.request(`/public/records/${child.id}`)
    expect(childDetail.status).toBe(200)
    const childBody = (await childDetail.json()) as {
      record: { values: Record<string, unknown> }
      parent: { id: string } | null
    }
    expect(childBody.record.values).toMatchObject({ title: 'レビュー改' })
    expect(childBody.record.values).not.toHaveProperty('childInternal')
    expect(childBody.parent?.id).toBe(parent.id)

    // The viewer list stays parent-only.
    const list = (await (await app.request('/public/records')).json()) as {
      records: { id: string }[]
    }
    expect(list.records.map((record) => record.id)).toContain(parent.id)
    expect(list.records.map((record) => record.id)).not.toContain(child.id)

    // Unpublishing the parent hides the child again, keeping its state.
    expect((await post(`/records/${parent.id}/unpublish`)).status).toBe(200)
    expect((await app.request(`/public/records/${child.id}`)).status).toBe(404)
    const childAdmin = (await (
      await app.request(`/records/${child.id}`, { headers: adminHeaders })
    ).json()) as StoredRecord
    expect(childAdmin.status).toBe('published')

    // Deleting the parent logically deletes the child too.
    expect((await post(`/records/${parent.id}/delete`)).status).toBe(200)
    const deletedChild = (await (
      await app.request(`/records/${child.id}`, { headers: adminHeaders })
    ).json()) as StoredRecord
    expect(deletedChild.status).toBe('deleted')
    expect((await app.request(`/public/records/${child.id}`)).status).toBe(404)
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
