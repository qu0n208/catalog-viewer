/**
 * Image upload handling (FR-IMG-01/02/06): only JPEG/PNG/WebP up to
 * 7 MB, metadata (EXIF/XMP/text chunks) stripped before storage, the
 * binary kept in S3-compatible object storage and only the key kept
 * in record values. No image library is used: stripping removes the
 * metadata segments/chunks without re-encoding the picture data.
 */

export const MAX_IMAGE_BYTES = 7 * 1024 * 1024
export const DEFAULT_MAX_IMAGES = 10

export type ImageContentType = 'image/jpeg' | 'image/png' | 'image/webp'

export interface StoredImage {
  body: Uint8Array
  contentType: ImageContentType
}

export interface ImageStore {
  ensureBucket(): Promise<void>
  put(key: string, image: StoredImage): Promise<void>
  get(key: string): Promise<StoredImage | null>
}

const EXTENSIONS: Record<ImageContentType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export const IMAGE_KEY_PATTERN = /^img-[0-9a-f-]{36}\.(jpg|png|webp)$/

export function detectImageType(bytes: Uint8Array): ImageContentType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length >= 8 && png.every((byte, index) => bytes[index] === byte)) {
    return 'image/png'
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}

function stripJpeg(bytes: Uint8Array): Uint8Array {
  const out: number[] = [0xff, 0xd8]
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]!
    // Start of scan: the compressed data follows verbatim.
    if (marker === 0xda) {
      out.push(...bytes.slice(offset))
      return new Uint8Array(out)
    }
    const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!
    if (length < 2 || offset + 2 + length > bytes.length) break
    // Drop APP1 (EXIF/XMP) and COM segments; keep everything else.
    if (marker !== 0xe1 && marker !== 0xfe) {
      out.push(...bytes.slice(offset, offset + 2 + length))
    }
    offset += 2 + length
  }
  out.push(...bytes.slice(offset))
  return new Uint8Array(out)
}

const PNG_KEEP = new Set([
  'IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'cHRM', 'gAMA', 'iCCP',
  'sBIT', 'sRGB', 'bKGD', 'hIST', 'pHYs', 'sPLT',
])

function stripPng(bytes: Uint8Array): Uint8Array {
  const out: number[] = [...bytes.slice(0, 8)]
  let offset = 8
  while (offset + 12 <= bytes.length) {
    const length =
      (bytes[offset]! << 24) | (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) | bytes[offset + 3]!
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8))
    const total = 12 + length
    if (length < 0 || offset + total > bytes.length) break
    if (PNG_KEEP.has(type)) out.push(...bytes.slice(offset, offset + total))
    offset += total
    if (type === 'IEND') break
  }
  return new Uint8Array(out)
}

function stripWebp(bytes: Uint8Array): Uint8Array {
  const chunks: number[] = []
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const type = String.fromCharCode(...bytes.slice(offset, offset + 4))
    const length =
      bytes[offset + 4]! | (bytes[offset + 5]! << 8) |
      (bytes[offset + 6]! << 16) | (bytes[offset + 7]! << 24)
    const total = 8 + length + (length % 2)
    if (length < 0 || offset + total > bytes.length) break
    if (type !== 'EXIF' && type !== 'XMP ') {
      const chunk = [...bytes.slice(offset, offset + total)]
      // Clear the EXIF/XMP feature flags in VP8X.
      if (type === 'VP8X' && chunk.length > 8) chunk[8] = chunk[8]! & ~0x0c
      chunks.push(...chunk)
    }
    offset += total
  }
  const body = [...'WEBP'].map((c) => c.charCodeAt(0)).concat(chunks)
  const size = body.length
  const header = [
    ...[...'RIFF'].map((c) => c.charCodeAt(0)),
    size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >> 24) & 0xff,
  ]
  return new Uint8Array([...header, ...body])
}

/** Removes EXIF and other metadata; picture data is not re-encoded. */
export function stripImageMetadata(
  bytes: Uint8Array,
  contentType: ImageContentType,
): Uint8Array {
  switch (contentType) {
    case 'image/jpeg':
      return stripJpeg(bytes)
    case 'image/png':
      return stripPng(bytes)
    case 'image/webp':
      return stripWebp(bytes)
  }
}

export type UploadResult =
  | { kind: 'ok'; key: string; contentType: ImageContentType; size: number }
  | { kind: 'too_large' }
  | { kind: 'unsupported' }

export async function uploadImage(
  store: ImageStore,
  bytes: Uint8Array,
): Promise<UploadResult> {
  if (bytes.length > MAX_IMAGE_BYTES) return { kind: 'too_large' }
  const contentType = detectImageType(bytes)
  if (!contentType) return { kind: 'unsupported' }
  const stripped = stripImageMetadata(bytes, contentType)
  const key = `img-${crypto.randomUUID()}.${EXTENSIONS[contentType]}`
  await store.ensureBucket()
  await store.put(key, { body: stripped, contentType })
  return { kind: 'ok', key, contentType, size: stripped.length }
}

/** In-memory store for tests and OpenAPI generation. */
export function createMemoryImageStore(): ImageStore & { objects: Map<string, StoredImage> } {
  const objects = new Map<string, StoredImage>()
  return {
    objects,
    ensureBucket: async () => {},
    put: async (key, image) => {
      objects.set(key, image)
    },
    get: async (key) => objects.get(key) ?? null,
  }
}

export interface S3Config {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as ArrayBuffer)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function hmac(key: Uint8Array, data: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw', key as unknown as ArrayBuffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(data))
  return new Uint8Array(signature)
}

/**
 * Minimal path-style S3 client signed with SigV4 via WebCrypto, so no
 * cloud SDK dependency is needed and any S3-compatible storage works.
 */
export function createS3ImageStore(config: S3Config): ImageStore {
  const base = config.endpoint.replace(/\/$/, '')
  let bucketReady: Promise<void> | undefined

  async function signedFetch(
    method: string,
    path: string,
    body?: Uint8Array,
    contentType?: string,
  ): Promise<Response> {
    const now = new Date()
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
    const dateStamp = amzDate.slice(0, 8)
    const payloadHash = await sha256Hex(body ?? new Uint8Array())
    const url = new URL(`${base}${path}`)
    const headers: Record<string, string> = {
      host: url.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    }
    if (contentType) headers['content-type'] = contentType
    const signedHeaders = Object.keys(headers).sort().join(';')
    const canonicalHeaders = Object.keys(headers)
      .sort()
      .map((name) => `${name}:${headers[name]}\n`)
      .join('')
    const canonicalRequest = [
      method, url.pathname, '', canonicalHeaders, signedHeaders, payloadHash,
    ].join('\n')
    const scope = `${dateStamp}/${config.region}/s3/aws4_request`
    const stringToSign = [
      'AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest),
    ].join('\n')
    let key = await hmac(new TextEncoder().encode(`AWS4${config.secretAccessKey}`), dateStamp)
    key = await hmac(key, config.region)
    key = await hmac(key, 's3')
    key = await hmac(key, 'aws4_request')
    const signature = [...(await hmac(key, stringToSign))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    headers.authorization =
      `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`
    return fetch(url, {
      method,
      headers,
      body: body as never,
      signal: AbortSignal.timeout(30_000),
    })
  }

  return {
    ensureBucket() {
      // Create the bucket if needed; an existing bucket is fine.
      bucketReady ??= (async () => {
        const response = await signedFetch('PUT', `/${config.bucket}`)
        if (!response.ok && response.status !== 409) {
          bucketReady = undefined
          throw new Error(`storage bucket creation failed: ${response.status}`)
        }
      })()
      return bucketReady
    },
    async put(key, image) {
      const response = await signedFetch(
        'PUT', `/${config.bucket}/${key}`, image.body, image.contentType,
      )
      if (!response.ok) throw new Error(`storage put failed: ${response.status}`)
    },
    async get(key) {
      const response = await signedFetch('GET', `/${config.bucket}/${key}`)
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`storage get failed: ${response.status}`)
      const contentType = response.headers.get('content-type')
      return {
        body: new Uint8Array(await response.arrayBuffer()),
        contentType: (contentType as ImageContentType) ?? 'image/jpeg',
      }
    },
  }
}
