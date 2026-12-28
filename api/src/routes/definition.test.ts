import { describe, expect, it } from 'vitest'
import { createMemoryUserRepository } from './memory-users.test-helper.js'
import { createApp, type AppDependencies } from '../app.js'
import type { DefinitionRepository, StoredDefinition } from '../db/definitions.js'
import {
  defaultDefinitionDocument,
  type DefinitionDocument,
} from '../services/definition-schema.js'

/** In-memory repository with the same version semantics as the SQL one. */
function createMemoryRepository(): DefinitionRepository & { stored: StoredDefinition[] } {
  const stored: StoredDefinition[] = []
  return {
    stored,
    async getLatest() {
      return stored.at(-1) ?? null
    },
    async save(expectedVersion, document) {
      const current = stored.at(-1)?.version ?? 0
      if (current !== expectedVersion) return null
      const version = expectedVersion + 1
      stored.push({ version, document })
      return version
    },
    async saveWithRewrites(expectedVersion, document) {
      return this.save(expectedVersion, document, 'test')
    },
  }
}

function createTestApp(repository: DefinitionRepository, devAdminEnabled = true) {
  const deps: AppDependencies = {
    checkDatabase: async () => {},
    checkStorage: async () => {},
    definitions: repository,
    records: {
      create: async () => { throw new Error('not used') },
      getById: async () => null,
      update: async () => null,
    updateStatus: async () => null,
      deleteWithChildren: async () => null,
      list: async () => [],
      listHistory: async () => [],
      restoreVersion: async () => null,
      recover: async () => null,
      rewriteValues: async () => {},
    },
    users: createMemoryUserRepository(),
  auth: { devAdminEnabled, nodeEnv: 'test' },
  }
  return createApp(deps)
}

function sampleDocument(): DefinitionDocument {
  const document = defaultDefinitionDocument()
  document.site.name = 'サンプル'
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
    ],
  }
  return document
}

const adminHeaders = { 'content-type': 'application/json', 'x-dev-admin': '1' }

describe('definition routes', () => {
  it('returns the initial template at version 0 before the first save', async () => {
    const app = createTestApp(createMemoryRepository())
    const res = await app.request('/definition')
    expect(res.status).toBe(200)
    const body = (await res.json()) as StoredDefinition
    expect(body.version).toBe(0)
    expect(body.document.recordTypes.parent.label).not.toBe('')
  })

  it('saves a definition as a new version and returns it on get', async () => {
    const app = createTestApp(createMemoryRepository())
    const document = sampleDocument()
    const saveRes = await app.request('/definition', {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ expectedVersion: 0, document }),
    })
    expect(saveRes.status).toBe(200)
    await expect(saveRes.json()).resolves.toMatchObject({ version: 1 })

    const getRes = await app.request('/definition')
    expect(getRes.status).toBe(200)
    const body = (await getRes.json()) as StoredDefinition
    expect(body.version).toBe(1)
    expect(body.document.site.name).toBe('サンプル')
    expect(body.document.recordTypes.parent.fields.map((field) => field.id)).toEqual([
      'name',
      'score',
    ])
  })

  it('saves numeric input method and rejects slider without max', async () => {
    const app = createTestApp(createMemoryRepository())
    const document = sampleDocument()
    document.recordTypes.parent.fields[1] = {
      ...document.recordTypes.parent.fields[1]!,
      inputMethod: 'stepSelect',
      step: 0.5,
    }
    const ok = await app.request('/definition', {
      method: 'PUT', headers: adminHeaders,
      body: JSON.stringify({ expectedVersion: 0, document }),
    })
    expect(ok.status).toBe(200)
    const invalid = sampleDocument()
    invalid.recordTypes.parent.fields[1] = {
      ...invalid.recordTypes.parent.fields[1]!,
      inputMethod: 'slider',
      max: undefined,
    }
    const rejected = await app.request('/definition', {
      method: 'PUT', headers: adminHeaders,
      body: JSON.stringify({ expectedVersion: 1, document: invalid }),
    })
    expect(rejected.status).toBe(400)
  })

  it('rejects a save based on a stale version as a conflict', async () => {
    const app = createTestApp(createMemoryRepository())
    const document = sampleDocument()
    const first = await app.request('/definition', {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ expectedVersion: 0, document }),
    })
    expect(first.status).toBe(200)

    const stale = await app.request('/definition', {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ expectedVersion: 0, document }),
    })
    expect(stale.status).toBe(409)
    await expect(stale.json()).resolves.toMatchObject({ currentVersion: 1 })
  })

  it('rejects saves without administrator authentication', async () => {
    const document = sampleDocument()
    const noHeader = await createTestApp(createMemoryRepository()).request('/definition', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expectedVersion: 0, document }),
    })
    expect(noHeader.status).toBe(401)

    const disabled = await createTestApp(createMemoryRepository(), false).request(
      '/definition',
      {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ expectedVersion: 0, document }),
      },
    )
    expect(disabled.status).toBe(401)
  })

  it('rejects a definition without a parent record type label', async () => {
    const app = createTestApp(createMemoryRepository())
    const document = sampleDocument()
    document.recordTypes.parent.label = ''
    const res = await app.request('/definition', {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ expectedVersion: 0, document }),
    })
    expect(res.status).toBe(400)
  })

  it('rejects duplicate field ids and unknown display references', async () => {
    const app = createTestApp(createMemoryRepository())
    const duplicate = sampleDocument()
    duplicate.recordTypes.parent.fields.push({ ...duplicate.recordTypes.parent.fields[0]! })
    const duplicateRes = await app.request('/definition', {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ expectedVersion: 0, document: duplicate }),
    })
    expect(duplicateRes.status).toBe(400)

    const unknownRef = sampleDocument()
    unknownRef.display.list.fields = ['missing']
    const unknownRes = await app.request('/definition', {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({ expectedVersion: 0, document: unknownRef }),
    })
    expect(unknownRes.status).toBe(400)
  })
})
