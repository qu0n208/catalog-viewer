import { describe, expect, it } from 'vitest'
import { createMemoryUserRepository } from './memory-users.test-helper.js'
import { createApp, type AppDependencies } from '../app.js'
import type { DefinitionRepository } from '../db/definitions.js'
import type {
  RecordHistoryEntry,
  RecordRepository,
  StoredRecord,
} from '../db/records.js'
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
        id: 'place',
        label: '位置',
        type: 'location',
        required: false,
        visibleToViewer: true,
        order: 5,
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
  let definitionVersion = 1
  let currentDocument = document
  const definitions: DefinitionRepository = {
    listVersions: async () => [],
    getVersion: async () => null,
    getLatest: async () => ({ version: definitionVersion, document: currentDocument }),
    save: async (expectedVersion, next) => {
      if (expectedVersion !== definitionVersion) return null
      definitionVersion += 1
      currentDocument = next
      return definitionVersion
    },
    saveWithRewrites: async (expectedVersion, next, rewrites, actorId) => {
      if (expectedVersion !== definitionVersion) return null
      definitionVersion += 1
      currentDocument = next
      await records.rewriteValues(rewrites, actorId)
      return definitionVersion
    },
  }
  const stored = new Map<string, StoredRecord>()
  const history = new Map<string, RecordHistoryEntry[]>()
  const appendHistory = (record: StoredRecord, actorId: string) => {
    const entries = history.get(record.id) ?? []
    entries.push({
      recordId: record.id,
      version: record.version,
      recordType: record.recordType,
      parentId: record.parentId,
      status: record.status,
      values: record.values,
      createdBy: actorId,
      createdAt: new Date().toISOString(),
    })
    history.set(record.id, entries.slice(-20))
  }
  const apply = (
    existing: StoredRecord,
    snapshot: Pick<StoredRecord, 'values' | 'status' | 'parentId'>,
    actorId: string,
  ): StoredRecord => {
    const updated: StoredRecord = {
      ...existing,
      ...snapshot,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    }
    stored.set(updated.id, updated)
    appendHistory(updated, actorId)
    return updated
  }
  const recoverChildren = (parentId: string, actorId: string) => {
    for (const record of [...stored.values()]) {
      if (record.parentId !== parentId || record.status !== 'deleted') continue
      const snapshot = [...(history.get(record.id) ?? [])]
        .reverse()
        .find((entry) => entry.status !== 'deleted')
      apply(
        record,
        snapshot
          ? { values: snapshot.values, status: snapshot.status, parentId }
          : { values: record.values, status: 'draft', parentId },
        actorId,
      )
    }
  }
  const records: RecordRepository = {
    async create(record) {
      const now = new Date().toISOString()
      const created: StoredRecord = {
        ...record,
        status: 'draft',
        version: 1,
        createdAt: now,
        updatedAt: now,
      }
      stored.set(created.id, created)
      appendHistory(created, record.createdBy)
      return created
    },
    async getById(id) {
      return stored.get(id) ?? null
    },
    async update(id, values, actorId, expectedVersion) {
      const existing = stored.get(id)
      if (!existing) return null
      if (expectedVersion !== undefined && existing.version !== expectedVersion) {
        return 'conflict'
      }
      return apply(
        existing,
        { values, status: existing.status, parentId: existing.parentId },
        actorId,
      )
    },
    async updateStatus(id, status, actorId) {
      const existing = stored.get(id)
      if (!existing) return null
      return apply(
        existing,
        { values: existing.values, status, parentId: existing.parentId },
        actorId,
      )
    },
    async deleteWithChildren(id, actorId) {
      const existing = stored.get(id)
      if (!existing) return null
      if (existing.status === 'deleted') return existing
      for (const record of [...stored.values()]) {
        if (record.parentId === id && record.status !== 'deleted') {
          apply(
            record,
            { values: record.values, status: 'deleted', parentId: record.parentId },
            actorId,
          )
        }
      }
      return apply(
        existing,
        { values: existing.values, status: 'deleted', parentId: existing.parentId },
        actorId,
      )
    },
    async list(options = {}) {
      const all = [...stored.values()]
        .filter((record) => !options.status || record.status === options.status)
        .filter((record) => !options.recordType || record.recordType === options.recordType)
        .filter((record) => !options.parentId || record.parentId === options.parentId)
        .filter((record) => !options.createdBy || record.createdBy === options.createdBy)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      const offset = options.offset ?? 0
      return options.limit === undefined ? all.slice(offset) : all.slice(offset, offset + options.limit)
    },
    async count(options = {}) {
      return [...stored.values()]
        .filter((record) => !options.status || record.status === options.status)
        .filter((record) => !options.recordType || record.recordType === options.recordType)
        .filter((record) => !options.parentId || record.parentId === options.parentId)
        .filter((record) => !options.createdBy || record.createdBy === options.createdBy).length
    },
    async listHistory(id) {
      return [...(history.get(id) ?? [])].reverse()
    },
    async restoreVersion(id, version, actorId) {
      const existing = stored.get(id)
      if (!existing) return null
      const snapshot = (history.get(id) ?? []).find((entry) => entry.version === version)
      if (!snapshot) return null
      if (
        existing.recordType === 'child' &&
        snapshot.status !== 'deleted' &&
        snapshot.parentId !== null &&
        stored.get(snapshot.parentId)?.status === 'deleted'
      ) {
        return 'conflict'
      }
      const restored = apply(
        existing,
        { values: snapshot.values, status: snapshot.status, parentId: snapshot.parentId },
        actorId,
      )
      if (
        existing.recordType === 'parent' &&
        existing.status === 'deleted' &&
        snapshot.status !== 'deleted'
      ) {
        recoverChildren(id, actorId)
      }
      return restored
    },
    async recover(id, actorId) {
      const existing = stored.get(id)
      if (!existing) return null
      if (existing.status !== 'deleted') return 'conflict'
      if (
        existing.recordType === 'child' &&
        existing.parentId !== null &&
        stored.get(existing.parentId)?.status === 'deleted'
      ) {
        return 'conflict'
      }
      const snapshot = [...(history.get(id) ?? [])]
        .reverse()
        .find((entry) => entry.status !== 'deleted')
      const recovered = apply(
        existing,
        snapshot
          ? { values: snapshot.values, status: snapshot.status, parentId: snapshot.parentId }
          : { values: existing.values, status: 'draft', parentId: existing.parentId },
        actorId,
      )
      if (existing.recordType === 'parent') recoverChildren(id, actorId)
      return recovered
    },
    async rewriteValues(updates, actorId) {
      for (const update of updates) {
        const existing = stored.get(update.id)
        if (!existing) continue
        apply(
          existing,
          { values: update.values, status: existing.status, parentId: existing.parentId },
          actorId,
        )
      }
    },
  }
  const deps: AppDependencies = {
    checkDatabase: async () => {},
    checkStorage: async () => {},
    definitions,
    records,
    users: createMemoryUserRepository(),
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
      { name: '店X', place: { latitude: 91, longitude: 0 } },
      { name: '店X', place: { latitude: 35, longitude: 181 } },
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


  it('searches, filters (AND), sorts with empties last, and pages the public list', async () => {
    const app = createTestApp()
    const publish = async (values: Record<string, unknown>) => {
      const res = await app.request('/records', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ values }),
      })
      const record = (await res.json()) as StoredRecord
      await app.request(`/records/${record.id}/publish`, {
        method: 'POST',
        headers: adminHeaders,
      })
      return record
    }
    const a = await publish({
      name: 'カレー店A',
      score: 4.5,
      genre: 'curry',
      tags: ['駅近'],
      place: { latitude: 35.0, longitude: 135.7 },
    })
    const b = await publish({ name: 'カレー店B', score: 3, genre: 'curry', tags: ['辛い'] })
    const c = await publish({ name: '麺店C', genre: 'curry', tags: ['駅近'] })
    const names = async (path: string) => {
      const res = await app.request(path)
      expect(res.status).toBe(200)
      const body = (await res.json()) as {
        records: { id: string; values: Record<string, unknown> }[]
        total: number
        page: number
        pageSize: number
      }
      return body
    }

    // Keyword search hits name and tags by default.
    expect((await names('/public/records?q=駅近')).records.map((r) => r.id).sort()).toEqual(
      [a.id, c.id].sort(),
    )
    // Configured search fields restrict the target.
    app.document.display.searchFields = ['name']
    expect((await names('/public/records?q=駅近')).total).toBe(0)
    app.document.display.searchFields = []

    // Filters combine with AND; numeric ranges use min..max.
    expect(
      (await names('/public/records?filter=genre:curry&filter=score:4..5')).records.map(
        (r) => r.id,
      ),
    ).toEqual([a.id])
    // Per-field parameters (viewer form shape) work too.
    expect((await names('/public/records?f_score=..3.5')).records.map((r) => r.id)).toEqual([
      b.id,
    ])
    // Non-visible fields cannot be filtered on.
    expect((await names('/public/records?filter=internalNote:x')).total).toBe(3)

    // Sorting puts empty values last in both directions.
    expect(
      (await names('/public/records?sort=score&order=asc')).records.map((r) => r.id),
    ).toEqual([b.id, a.id, c.id])
    expect(
      (await names('/public/records?sort=score&order=desc')).records.map((r) => r.id),
    ).toEqual([a.id, b.id, c.id])

    // Paging reports the total and returns the requested slice.
    const page2 = await names('/public/records?sort=score&order=asc&page=2&pageSize=2')
    expect(page2.total).toBe(3)
    expect(page2.page).toBe(2)
    expect(page2.records.map((r) => r.id)).toEqual([c.id])

    // Location values round-trip to the viewer.
    const all = await names('/public/records')
    expect(all.records.find((r) => r.id === a.id)?.values.place).toEqual({
      latitude: 35.0,
      longitude: 135.7,
    })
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

  it('keeps history, restores a past version as a new version, and rejects stale edits', async () => {
    const app = createTestApp()
    const post = (path: string, body?: unknown) =>
      app.request(path, {
        method: 'POST',
        headers: adminHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const created = (await (
      await post('/records', { values: { name: '店A', score: 4 } })
    ).json()) as StoredRecord
    expect(created.version).toBe(1)

    const updatedRes = await app.request(`/records/${created.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ values: { name: '店B', score: 3 }, expectedVersion: 1 }),
    })
    expect(updatedRes.status).toBe(200)
    await expect(updatedRes.json()).resolves.toMatchObject({ version: 2 })

    // A form opened at version 1 can no longer save over version 2.
    const stale = await app.request(`/records/${created.id}`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ values: { name: '店C' }, expectedVersion: 1 }),
    })
    expect(stale.status).toBe(409)

    const historyRes = await app.request(`/records/${created.id}/history`, {
      headers: adminHeaders,
    })
    expect(historyRes.status).toBe(200)
    const { history } = (await historyRes.json()) as { history: RecordHistoryEntry[] }
    expect(history.map((entry) => entry.version)).toEqual([2, 1])
    expect(history[1]?.values).toMatchObject({ name: '店A' })

    const restoredRes = await post(`/records/${created.id}/history/1/restore`)
    expect(restoredRes.status).toBe(200)
    await expect(restoredRes.json()).resolves.toMatchObject({
      version: 3,
      values: { name: '店A', score: 4 },
    })
  })

  it('recovers a deleted parent together with its children', async () => {
    const app = createTestApp()
    const post = (path: string, body?: unknown) =>
      app.request(path, {
        method: 'POST',
        headers: adminHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    const parent = (await (
      await post('/records', { values: { name: '親' } })
    ).json()) as StoredRecord
    const child = (await (
      await post('/records', {
        recordType: 'child',
        parentId: parent.id,
        values: { title: '子' },
      })
    ).json()) as StoredRecord
    expect((await post(`/records/${parent.id}/publish`)).status).toBe(200)
    expect((await post(`/records/${child.id}/publish`)).status).toBe(200)
    expect((await post(`/records/${parent.id}/delete`)).status).toBe(200)

    // The child alone cannot come back while the parent is deleted.
    expect((await post(`/records/${child.id}/recover`)).status).toBe(409)

    const recovered = await post(`/records/${parent.id}/recover`)
    expect(recovered.status).toBe(200)
    await expect(recovered.json()).resolves.toMatchObject({ status: 'published' })
    const childAfter = (await (
      await app.request(`/records/${child.id}`, { headers: adminHeaders })
    ).json()) as StoredRecord
    expect(childAfter.status).toBe('published')
    expect((await app.request(`/public/records/${child.id}`)).status).toBe(200)
  })

  it('warns on field removal, deletes values after confirmation, and prohibits narrowing', async () => {
    const app = createTestApp()
    const created = (await (
      await app.request('/records', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ values: { name: '店A', score: 4.5, genre: 'curry' } }),
      })
    ).json()) as StoredRecord

    const putDefinition = (document: DefinitionDocument, confirmWarnings = false) =>
      app.request('/definition', {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ expectedVersion: 1, document, confirmWarnings }),
      })

    // Narrowing score max 5 -> 4 while a 4.5 exists is prohibited.
    const narrowed = structuredClone(app.document)
    narrowed.recordTypes.parent.fields.find((f) => f.id === 'score')!.max = 4
    const narrowedRes = await putDefinition(narrowed)
    expect(narrowedRes.status).toBe(400)
    await expect(narrowedRes.json()).resolves.toMatchObject({
      prohibitions: [
        expect.objectContaining({ fieldId: 'score', code: 'range_narrowed', affectedCount: 1 }),
      ],
    })

    // Removing the genre field warns first, then deletes the value.
    const removed = structuredClone(app.document)
    removed.recordTypes.parent.fields = removed.recordTypes.parent.fields.filter(
      (f) => f.id !== 'genre',
    )
    const warned = await putDefinition(removed)
    expect(warned.status).toBe(400)
    await expect(warned.json()).resolves.toMatchObject({
      warnings: [
        expect.objectContaining({ fieldId: 'genre', code: 'field_removed', affectedCount: 1 }),
      ],
    })
    expect((await putDefinition(removed, true)).status).toBe(200)
    const after = (await (
      await app.request(`/records/${created.id}`, { headers: adminHeaders })
    ).json()) as StoredRecord
    expect(after.values).not.toHaveProperty('genre')
    expect(after.values).toMatchObject({ name: '店A', score: 4.5 })
  })

  it('serves sitemap entries for published records only, empty when inflow is off', async () => {
    const app = createTestApp()
    const create = async (body: Record<string, unknown>, publish: boolean) => {
      const res = await app.request('/records', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify(body),
      })
      const record = (await res.json()) as StoredRecord
      if (publish) {
        await app.request(`/records/${record.id}/publish`, {
          method: 'POST',
          headers: adminHeaders,
        })
      }
      return record
    }
    const parent = await create({ values: { name: '店A', score: 4 } }, true)
    const draft = await create({ values: { name: '店B', score: 3 } }, false)
    const child = await create(
      { values: { title: 'レビュー1' }, recordType: 'child', parentId: parent.id },
      true,
    )
    const orphanChild = await create(
      { values: { title: 'レビュー2' }, recordType: 'child', parentId: draft.id },
      true,
    )

    const sitemap = (await (await app.request('/public/sitemap')).json()) as {
      searchInflow: boolean
      entries: { id: string }[]
    }
    expect(sitemap.searchInflow).toBe(true)
    expect(sitemap.entries.map((entry) => entry.id).sort()).toEqual(
      [parent.id, child.id].sort(),
    )
    expect(sitemap.entries.map((entry) => entry.id)).not.toContain(draft.id)
    expect(sitemap.entries.map((entry) => entry.id)).not.toContain(orphanChild.id)

    app.document.site.searchInflow = false
    const off = (await (await app.request('/public/sitemap')).json()) as {
      searchInflow: boolean
      entries: { id: string }[]
    }
    expect(off).toEqual({ searchInflow: false, entries: [] })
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
  it('validates slider/step values against the defined step', () => {
    const fields = sampleDocument().recordTypes.parent.fields.map((field) =>
      field.id === 'score' ? { ...field, inputMethod: 'stepSelect' as const, step: 0.5 } : field,
    )
    expect(validateRecordValues(fields, { score: 4.5 })).toEqual([])
    expect(validateRecordValues(fields, { score: 4.3 })).toEqual([
      expect.objectContaining({ fieldId: 'score', code: 'out_of_range' }),
    ])
  })
  it('lists existing tag candidates per field and keeps free input working', async () => {
    const app = createTestApp()
    const create = async (tags: string[]) => {
      const res = await app.request('/records', { method: 'POST', headers: adminHeaders, body: JSON.stringify({ values: { name: '店', tags } }) })
      expect(res.status).toBe(201)
      return (await res.json()) as StoredRecord
    }
    await create(['辛い', '駅近', '辛い'])
    await create(['辛い', '安い'])
    const deleted = await create(['削除済みのみ'])
    await app.request(`/records/${deleted.id}/delete`, { method: 'POST', headers: adminHeaders })

    const unauthenticated = await app.request('/records/tags?recordType=parent')
    expect(unauthenticated.status).toBe(401)
    const res = await app.request('/records/tags?recordType=parent', { headers: adminHeaders })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      tags: { tags: [{ value: '辛い', count: 2 }, { value: '安い', count: 1 }, { value: '駅近', count: 1 }] },
    })
    // A brand-new free-input tag still saves and then becomes a candidate.
    await create(['新規'])
    const after = await app.request('/records/tags', { headers: adminHeaders })
    const body = (await after.json()) as { tags: Record<string, { value: string }[]> }
    expect(body.tags.tags?.map((tag) => tag.value)).toContain('新規')
  })
  it('pages the admin list with default 20 and at most 100', async () => {
    const app = createTestApp()
    for (let i = 0; i < 25; i += 1) {
      const res = await app.request('/records', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ values: { name: `店${i}` } }),
      })
      expect(res.status).toBe(201)
    }
    const first = (await (
      await app.request('/records', { headers: adminHeaders })
    ).json()) as { records: StoredRecord[]; total: number; page: number; pageSize: number }
    expect(first.records).toHaveLength(20)
    expect(first).toMatchObject({ total: 25, page: 1, pageSize: 20 })
    const second = (await (
      await app.request('/records?page=2', { headers: adminHeaders })
    ).json()) as { records: StoredRecord[] }
    expect(second.records).toHaveLength(5)
    const capped = await app.request('/records?pageSize=101', { headers: adminHeaders })
    expect(capped.status).toBe(400)
  })
  it('rejects tag counts and lengths over the limits', () => {
    const fields = sampleDocument().recordTypes.parent.fields
    const many = Array.from({ length: 21 }, (_, i) => `tag${i}`)
    expect(validateRecordValues(fields, { tags: many })).toEqual([
      expect.objectContaining({ fieldId: 'tags', code: 'out_of_range' }),
    ])
    expect(validateRecordValues(fields, { tags: ['x'.repeat(51)] })).toEqual([
      expect.objectContaining({ fieldId: 'tags', code: 'too_long' }),
    ])
    expect(validateRecordValues(fields, { tags: ['x'.repeat(50)] })).toEqual([])
  })
  it('accepts only strict ISO datetimes with seconds and offset', () => {
    const fields = [
      {
        id: 'at',
        label: '日時',
        type: 'datetime' as const,
        required: false,
        visibleToViewer: true,
        order: 0,
      },
    ]
    expect(validateRecordValues(fields, { at: '2026-12-27T21:00:00+09:00' })).toEqual([])
    expect(validateRecordValues(fields, { at: '2026-12-27T12:00:00.000Z' })).toEqual([])
    for (const loose of ['2026-12-27', '2026/12/27 21:00', '2026-12-27T21:00', '2026-12-27T21:00:00']) {
      expect(validateRecordValues(fields, { at: loose })).toEqual([
        expect.objectContaining({ fieldId: 'at', code: 'invalid_type' }),
      ])
    }
  })
})
