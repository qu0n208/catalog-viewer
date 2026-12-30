import { readFileSync } from 'node:fs'
import { createMemoryUserRepository } from './routes/memory-users.test-helper.js'
import { describe, expect, it } from 'vitest'
import { createApp, createOpenApiDocument } from './app.js'

const okDeps = {
  checkDatabase: async () => {},
  checkStorage: async () => {},
  definitions: {
    listVersions: async () => [],
    getVersion: async () => null,
    getLatest: async () => null,
    save: async () => null,
    saveWithRewrites: async () => null,
  },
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
  auth: { devAdminEnabled: false, nodeEnv: 'test' },
}

describe('health route', () => {
  it('returns ok when database and storage are reachable', async () => {
    const res = await createApp(okDeps).request('/health')
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      status: 'ok',
      checks: { database: 'ok', storage: 'ok' },
    })
  })

  it('returns degraded when a dependency is unreachable', async () => {
    const app = createApp({
      ...okDeps,
      checkDatabase: async () => {
        throw new Error('down')
      },
    })
    const res = await app.request('/health')
    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toEqual({
      status: 'degraded',
      checks: { database: 'error', storage: 'ok' },
    })
  })
})

describe('request body limit', () => {
  it('rejects JSON bodies over 1 MB with 413', async () => {
    const app = createApp(okDeps)
    const res = await app.request('/records', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ values: { name: 'x'.repeat(1024 * 1024) } }),
    })
    expect(res.status).toBe(413)
  })
})

describe('OpenAPI document', () => {
  it('matches the committed document', () => {
    const committed = JSON.parse(readFileSync('docs/api/openapi.json', 'utf8')) as object
    expect(createOpenApiDocument(okDeps)).toEqual(committed)
  })
})
