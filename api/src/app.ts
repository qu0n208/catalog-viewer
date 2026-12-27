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

export interface AppDependencies extends HealthDependencies, RecordDependencies, UserDependencies {
  auth: AuthConfig
  images?: ImageStore
}

export function createApp(deps: AppDependencies): OpenAPIHono {
  const app = new OpenAPIHono()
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
