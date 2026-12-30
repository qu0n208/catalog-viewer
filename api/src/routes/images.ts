import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi'
import { resolveActor, type AuthConfig } from '../services/auth.js'
import {
  IMAGE_KEY_PATTERN,
  uploadImage,
  type ImageStore,
} from '../services/images.js'
import type { UserDependencies } from '../services/users.js'

const errorSchema = z.object({ message: z.string() }).openapi('ImageError')

const uploadRoute = createRoute({
  method: 'post',
  path: '/images',
  request: {
    body: {
      content: {
        'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) },
        'image/png': { schema: z.string().openapi({ format: 'binary' }) },
        'image/webp': { schema: z.string().openapi({ format: 'binary' }) },
      },
      required: true,
    },
  },
  responses: {
    201: {
      content: {
        'application/json': {
          schema: z
            .object({ key: z.string(), contentType: z.string(), size: z.number().int() })
            .openapi('UploadedImage'),
        },
      },
      description: 'Stored after metadata stripping; keep the key in the record value',
    },
    401: { content: { 'application/json': { schema: errorSchema } }, description: 'Authentication is required' },
    413: { content: { 'application/json': { schema: errorSchema } }, description: 'Image exceeds 7 MB' },
    415: { content: { 'application/json': { schema: errorSchema } }, description: 'Only JPEG, PNG and WebP are accepted' },
  },
})

const getRoute = createRoute({
  method: 'get',
  path: '/images/{key}',
  request: { params: z.object({ key: z.string() }) },
  responses: {
    200: {
      content: { 'image/jpeg': { schema: z.string().openapi({ format: 'binary' }) } },
      description: 'The stored image (metadata already stripped)',
    },
    404: { content: { 'application/json': { schema: errorSchema } }, description: 'Image not found' },
  },
})

export function registerImageRoutes(
  app: OpenAPIHono,
  deps: UserDependencies & { images: ImageStore },
  auth: AuthConfig,
): void {
  app.openapi(uploadRoute, async (c) => {
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    if (!actor) return c.json({ message: 'Authentication is required' }, 401)
    const bytes = new Uint8Array(await c.req.raw.arrayBuffer())
    const result = await uploadImage(deps.images, bytes)
    if (result.kind === 'too_large') return c.json({ message: 'Image exceeds 7 MB' }, 413)
    if (result.kind === 'unsupported') {
      return c.json({ message: 'Only JPEG, PNG and WebP are accepted' }, 415)
    }
    return c.json(
      { key: result.key, contentType: result.contentType, size: result.size },
      201,
    )
  })

  app.openapi(getRoute, async (c) => {
    const { key } = c.req.valid('param')
    if (!IMAGE_KEY_PATTERN.test(key)) return c.json({ message: 'Image not found' }, 404)
    const image = await deps.images.get(key)
    if (!image) return c.json({ message: 'Image not found' }, 404)
    return new Response(image.body as never, {
      headers: {
        'content-type': image.contentType,
        'cache-control': 'public, max-age=31536000, immutable',
        'x-content-type-options': 'nosniff',
      },
    })
  })
}
