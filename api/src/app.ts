import { OpenAPIHono } from '@hono/zod-openapi'
import { registerHealthRoute } from './routes/health.js'
import type { HealthDependencies } from './services/health.js'

export function createApp(deps: HealthDependencies): OpenAPIHono {
  const app = new OpenAPIHono()
  registerHealthRoute(app, deps)
  app.doc('/openapi.json', {
    openapi: '3.0.0',
    info: { title: 'catalog-viewer API', version: '0.1.0' },
  })
  return app
}

export function createOpenApiDocument(deps: HealthDependencies): object {
  return createApp(deps).getOpenAPIDocument({
    openapi: '3.0.0',
    info: { title: 'catalog-viewer API', version: '0.1.0' },
  })
}
