import { describe, expect, it } from 'vitest'
import { createApp, type AppDependencies } from '../app.js'
import {
  createMemoryImageStore,
  MAX_IMAGE_BYTES,
  stripImageMetadata,
} from '../services/images.js'
import { validateRecordValues } from '../services/record-validation.js'
import { createMemoryUserRepository } from './memory-users.test-helper.js'

function jpegWithExif(): Uint8Array {
  const exif = [...'Exif\0\0GPSDATA'].map((c) => c.charCodeAt(0))
  const app1 = [0xff, 0xe1, 0, exif.length + 2, ...exif]
  const sos = [0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0x11, 0x22, 0xff, 0xd9]
  return new Uint8Array([0xff, 0xd8, ...app1, ...sos])
}

function createTestApp() {
  const images = createMemoryImageStore()
  const deps: AppDependencies = {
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
    images,
    auth: { devAdminEnabled: true, nodeEnv: 'test' },
  }
  return { app: createApp(deps), images }
}

const adminHeaders = { 'x-dev-admin': '1', 'content-type': 'image/jpeg' }

describe('image upload', () => {
  it('requires authentication', async () => {
    const { app } = createTestApp()
    const res = await app.request('/images', {
      method: 'POST',
      headers: { 'content-type': 'image/jpeg' },
      body: jpegWithExif(),
    })
    expect(res.status).toBe(401)
  })

  it('strips EXIF, stores by key and serves the stripped image', async () => {
    const { app, images } = createTestApp()
    const res = await app.request('/images', {
      method: 'POST',
      headers: adminHeaders,
      body: jpegWithExif(),
    })
    expect(res.status).toBe(201)
    const { key } = (await res.json()) as { key: string }
    expect(key).toMatch(/^img-[0-9a-f-]{36}\.jpg$/)
    const stored = images.objects.get(key)!
    expect(new TextDecoder().decode(stored.body)).not.toContain('GPSDATA')

    const served = await app.request(`/images/${key}`)
    expect(served.status).toBe(200)
    expect(served.headers.get('content-type')).toBe('image/jpeg')
  })

  it('rejects unsupported formats and oversize images', async () => {
    const { app } = createTestApp()
    const svg = await app.request('/images', {
      method: 'POST',
      headers: { ...adminHeaders, 'content-type': 'image/svg+xml' },
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    })
    expect(svg.status).toBe(415)

    const big = new Uint8Array(MAX_IMAGE_BYTES + 1)
    big.set([0xff, 0xd8, 0xff])
    const oversize = await app.request('/images', {
      method: 'POST',
      headers: adminHeaders,
      body: big,
    })
    expect(oversize.status).toBe(413)
  })

  it('returns 404 for unknown or malformed keys', async () => {
    const { app } = createTestApp()
    expect((await app.request('/images/nope')).status).toBe(404)
    expect(
      (await app.request('/images/img-00000000-0000-0000-0000-000000000000.jpg')).status,
    ).toBe(404)
  })
})

describe('stripImageMetadata', () => {
  it('drops PNG text/exif chunks and WebP EXIF chunks', () => {
    const chunk = (type: string, data: number[]) => {
      const len = data.length
      return [
        (len >> 24) & 255, (len >> 16) & 255, (len >> 8) & 255, len & 255,
        ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0,
      ]
    }
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ...chunk('IHDR', new Array(13).fill(0)),
      ...chunk('tEXt', [...'GPS'].map((c) => c.charCodeAt(0))),
      ...chunk('IDAT', [1, 2, 3]),
      ...chunk('IEND', []),
    ])
    const strippedPng = stripImageMetadata(png, 'image/png')
    expect(new TextDecoder().decode(strippedPng)).not.toContain('GPS')
    expect(new TextDecoder().decode(strippedPng)).toContain('IDAT')

    const webpChunk = (type: string, data: number[]) => [
      ...[...type].map((c) => c.charCodeAt(0)),
      data.length & 255, 0, 0, 0, ...data, ...(data.length % 2 ? [0] : []),
    ]
    const body = [
      ...[...'WEBP'].map((c) => c.charCodeAt(0)),
      ...webpChunk('VP8 ', [1, 2, 3, 4]),
      ...webpChunk('EXIF', [...'GPS'].map((c) => c.charCodeAt(0))),
    ]
    const webp = new Uint8Array([
      ...[...'RIFF'].map((c) => c.charCodeAt(0)),
      body.length & 255, 0, 0, 0, ...body,
    ])
    const strippedWebp = stripImageMetadata(webp, 'image/webp')
    expect(new TextDecoder().decode(strippedWebp)).not.toContain('GPS')
    expect(new TextDecoder().decode(strippedWebp)).toContain('VP8 ')
  })
})

describe('image field validation', () => {
  const fields = [
    {
      id: 'photos', label: '写真', type: 'image' as const, required: false,
      visibleToViewer: true, order: 0, maxCount: 2,
    },
  ]
  const ref = (n: number) => ({
    key: `img-00000000-0000-0000-0000-00000000000${n}.jpg`,
    alt: 'alt',
  })

  it('accepts references within the count limit', () => {
    expect(validateRecordValues(fields, { photos: [ref(1), ref(2)] })).toEqual([])
  })

  it('rejects over-count and malformed references', () => {
    expect(validateRecordValues(fields, { photos: [ref(1), ref(2), ref(3)] })).toHaveLength(1)
    expect(
      validateRecordValues(fields, { photos: [{ key: '../secret', alt: '' }] }),
    ).toHaveLength(1)
  })
})
