import { OpenAPIHono } from '@hono/zod-openapi'
import { registerAuthRoutes } from './routes/auth.js'
import { registerDefinitionRoutes } from './routes/definition.js'
import { registerHealthRoute } from './routes/health.js'
import { registerImageRoutes } from './routes/images.js'
import { registerRecordRoutes } from './routes/records.js'
import type { AuthConfig } from './services/auth.js'
import type { RecordDependencies } from './services/records.js'
import type { HealthDependencies } from './services/health.js'
import { createMemoryImageStore, type ImageStore } from './services/images.js'
import type { UserDependencies } from './services/users.js'
import type { AuditRepository } from './db/audit.js'

/** Request body cap for JSON APIs; image upload keeps its own 7 MB cap. */
export const MAX_BODY_BYTES = 1024 * 1024
export const MAX_IMAGE_BODY_BYTES = 7 * 1024 * 1024

export interface AppDependencies extends HealthDependencies, RecordDependencies, UserDependencies {
  auth: AuthConfig
  images?: ImageStore
  audit?: AuditRepository
}

export function createApp(deps: AppDependencies): OpenAPIHono {
  const app = new OpenAPIHono()
  app.use('*', async (c, next) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      const limit = c.req.path === '/images' ? MAX_IMAGE_BODY_BYTES : MAX_BODY_BYTES
      const declared = Number(c.req.header('content-length') ?? 0)
      if (declared > limit) return c.json({ message: 'Request body too large' }, 413)
      if (!c.req.header('content-length')) {
        const body = await c.req.raw.clone().arrayBuffer()
        if (body.byteLength > limit) {
          return c.json({ message: 'Request body too large' }, 413)
        }
      }
    }
    await next()
  })
  registerHealthRoute(app, deps)
  registerAuthRoutes(app, deps, deps.auth)
  registerDefinitionRoutes(app, deps, deps.auth)
  registerRecordRoutes(app, deps, deps.auth)
  registerImageRoutes(app, { ...deps, images: deps.images ?? createMemoryImageStore() }, deps.auth)
  app.doc('/openapi.json', {
    openapi: '3.0.0',
    info: { title: 'catalog-viewer API', version: '0.1.0' },
  })
  return app
}

export function createOpenApiDocument(deps: AppDependencies): object {
  return createApp(deps).getOpenAPIDocument({
    openapi: '3.0.0',
    info: { title: 'catalog-viewer API', version: '0.1.0' },
  })
}
