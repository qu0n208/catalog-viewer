import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi'
import { getHealth, type HealthDependencies } from '../services/health.js'

const checkStatus = z.enum(['ok', 'error'])

const healthSchema = z
  .object({
    status: z.enum(['ok', 'degraded']),
    checks: z.object({
      database: checkStatus,
      storage: checkStatus,
    }),
  })
  .openapi('Health')

const healthRoute = createRoute({
  method: 'get',
  path: '/health',
  responses: {
    200: {
      content: { 'application/json': { schema: healthSchema } },
      description: 'All dependencies are reachable',
    },
    503: {
      content: { 'application/json': { schema: healthSchema } },
      description: 'At least one dependency is unreachable',
    },
  },
})

export function registerHealthRoute(app: OpenAPIHono, deps: HealthDependencies): void {
  app.openapi(healthRoute, async (c) => {
    const health = await getHealth(deps)
    return c.json(health, health.status === 'ok' ? 200 : 503)
  })
}
