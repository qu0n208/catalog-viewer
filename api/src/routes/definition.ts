import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi'
import { resolveActor, type AuthConfig } from '../services/auth.js'
import {
  getDefinition,
  saveDefinition,
  type DefinitionDependencies,
} from '../services/definition.js'
import { definitionDocumentSchema } from '../services/definition-schema.js'

const definitionResponseSchema = z
  .object({
    version: z.number().int().min(0),
    document: definitionDocumentSchema,
  })
  .openapi('Definition')

const saveDefinitionRequestSchema = z
  .object({
    expectedVersion: z.number().int().min(0),
    document: definitionDocumentSchema,
  })
  .openapi('SaveDefinitionRequest')

const errorSchema = z
  .object({
    message: z.string(),
    currentVersion: z.number().int().min(0).optional(),
  })
  .openapi('Error')

const getDefinitionRoute = createRoute({
  method: 'get',
  path: '/definition',
  responses: {
    200: {
      content: { 'application/json': { schema: definitionResponseSchema } },
      description: 'Latest metadata definition (version 0 before the first save)',
    },
  },
})

const saveDefinitionRoute = createRoute({
  method: 'put',
  path: '/definition',
  request: {
    body: {
      content: { 'application/json': { schema: saveDefinitionRequestSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { 'application/json': { schema: definitionResponseSchema } },
      description: 'Saved as a new version',
    },
    401: {
      content: { 'application/json': { schema: errorSchema } },
      description: 'Administrator authentication is required',
    },
    409: {
      content: { 'application/json': { schema: errorSchema } },
      description: 'Version conflict; reload the latest definition and retry',
    },
  },
})

export function registerDefinitionRoutes(
  app: OpenAPIHono,
  deps: DefinitionDependencies,
  auth: AuthConfig,
): void {
  app.openapi(getDefinitionRoute, async (c) => {
    const definition = await getDefinition(deps)
    return c.json(definition, 200)
  })

  app.openapi(saveDefinitionRoute, async (c) => {
    const { expectedVersion, document } = c.req.valid('json')
    const actor = resolveActor(auth, c.req.raw.headers)
    const result = await saveDefinition(deps, actor, expectedVersion, document)
    if (result.kind === 'forbidden') {
      return c.json({ message: 'Administrator authentication is required' }, 401)
    }
    if (result.kind === 'conflict') {
      return c.json(
        {
          message: 'The definition was updated by someone else. Reload and retry.',
          currentVersion: result.currentVersion,
        },
        409,
      )
    }
    return c.json({ version: result.version, document: result.document }, 200)
  })
}
