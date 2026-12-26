import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createApp, createOpenApiDocument } from './app.js'

const okDeps = {
  checkDatabase: async () => {},
  checkStorage: async () => {},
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
      checkDatabase: async () => {
        throw new Error('down')
      },
      checkStorage: async () => {},
    })
    const res = await app.request('/health')
    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toEqual({
      status: 'degraded',
      checks: { database: 'error', storage: 'ok' },
    })
  })
})

describe('OpenAPI document', () => {
  it('matches the committed document', () => {
    const committed = JSON.parse(readFileSync('docs/api/openapi.json', 'utf8')) as object
    expect(createOpenApiDocument(okDeps)).toEqual(committed)
  })
})
