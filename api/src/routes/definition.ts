import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi'
import { resolveActor, type AuthConfig } from '../services/auth.js'
import {
  exportDefinition,
  getDefinition,
  listDefinitionHistory,
  publicDefinitionDocument,
  restoreDefinitionVersion,
  saveDefinition,
  type DefinitionDependencies,
  type SaveDefinitionResult,
} from '../services/definition.js'
import type { Actor } from '../services/auth.js'
import type { UserDependencies } from '../services/users.js'
import { recordAudit, type AuditRepository } from '../db/audit.js'
import {
  definitionDocumentBaseSchema,
  definitionDocumentSchema,
} from '../services/definition-schema.js'

const definitionResponseSchema = z
  .object({
    version: z.number().int().min(0),
    // Unauthenticated callers receive the public variant without
    // permission settings and non-viewer-visible fields.
    document: definitionDocumentBaseSchema
      .omit({ permissions: true, operations: true })
      .extend({
        permissions: z
          .object({
            editorScope: z.enum(['all', 'own']),
            deleteScope: z.enum(['all', 'own']).optional(),
          })
          .optional(),
        operations: z
          .object({ backupFrequency: z.enum(['weekly', 'daily']) })
          .optional(),
      }),
  })
  .openapi('Definition')

const saveDefinitionRequestSchema = z
  .object({
    expectedVersion: z.number().int().min(0),
    document: definitionDocumentSchema,
    // Set after the administrator confirmed data-losing warnings.
    confirmWarnings: z.boolean().optional(),
  })
  .openapi('SaveDefinitionRequest')

const definitionChangeIssueSchema = z.object({
  recordType: z.enum(['parent', 'child']),
  fieldId: z.string(),
  code: z.string(),
  message: z.string(),
  affectedCount: z.number().int().min(0),
})

const errorSchema = z
  .object({
    message: z.string(),
    currentVersion: z.number().int().min(0).optional(),
    prohibitions: z.array(definitionChangeIssueSchema).optional(),
    warnings: z.array(definitionChangeIssueSchema).optional(),
  })
  .openapi('Error')

const getDefinitionRoute = createRoute({
  method: 'get',
  path: '/definition',
  responses: {
    200: {
      content: { 'application/json': { schema: definitionResponseSchema } },
      description: 'Latest metadata definition; unauthenticated callers get the public variant (viewer-visible fields only, no permission settings)',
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
    400: {
      content: { 'application/json': { schema: errorSchema } },
      description:
        'Definition change is prohibited, or loses existing data and needs warning confirmation',
    },
    401: {
      content: { 'application/json': { schema: errorSchema } },
      description: 'Authentication is required',
    },
    403: {
      content: { 'application/json': { schema: errorSchema } },
      description: 'Administrator role is required',
    },
    409: {
      content: { 'application/json': { schema: errorSchema } },
      description: 'Version conflict; reload the latest definition and retry',
    },
  },
})

const adminErrorResponses = {
  401: {
    content: { 'application/json': { schema: errorSchema } },
    description: 'Authentication is required',
  },
  403: {
    content: { 'application/json': { schema: errorSchema } },
    description: 'Administrator role is required',
  },
} as const

const exportDefinitionRoute = createRoute({
  method: 'get',
  path: '/definition/export',
  responses: {
    200: {
      content: { 'application/json': { schema: definitionResponseSchema } },
      description:
        'Latest definition for carrying to another environment; contains no secrets or IdP settings. Administrator only',
    },
    ...adminErrorResponses,
  },
})

const importDefinitionRoute = createRoute({
  method: 'post',
  path: '/definition/import',
  request: {
    body: {
      content: { 'application/json': { schema: saveDefinitionRequestSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { 'application/json': { schema: definitionResponseSchema } },
      description: 'Imported as a new version',
    },
    400: {
      content: { 'application/json': { schema: errorSchema } },
      description:
        'Invalid document, prohibited change, or data-losing change needing warning confirmation',
    },
    ...adminErrorResponses,
    409: {
      content: { 'application/json': { schema: errorSchema } },
      description: 'Version conflict; reload the latest definition and retry',
    },
  },
})

const historyResponseSchema = z
  .object({
    versions: z.array(
      z.object({
        version: z.number().int().min(1),
        createdBy: z.string(),
        createdAt: z.string(),
      }),
    ),
  })
  .openapi('DefinitionHistory')

const listHistoryRoute = createRoute({
  method: 'get',
  path: '/definition/history',
  responses: {
    200: {
      content: { 'application/json': { schema: historyResponseSchema } },
      description: 'Definition versions, newest first. Administrator only',
    },
    ...adminErrorResponses,
  },
})

const restoreDefinitionRoute = createRoute({
  method: 'post',
  path: '/definition/history/{version}/restore',
  request: {
    params: z.object({ version: z.coerce.number().int().min(1) }),
    body: {
      content: {
        'application/json': {
          schema: z.object({
            expectedVersion: z.number().int().min(0),
            confirmWarnings: z.boolean().optional(),
          }),
        },
      },
      required: true,
    },
  },
  responses: {
    200: {
      content: { 'application/json': { schema: definitionResponseSchema } },
      description: 'Past version re-applied as a new version',
    },
    400: {
      content: { 'application/json': { schema: errorSchema } },
      description:
        'Prohibited change, or data-losing change needing warning confirmation',
    },
    ...adminErrorResponses,
    404: {
      content: { 'application/json': { schema: errorSchema } },
      description: 'No such definition version',
    },
    409: {
      content: { 'application/json': { schema: errorSchema } },
      description: 'Version conflict; reload the latest definition and retry',
    },
  },
})

export function registerDefinitionRoutes(
  app: OpenAPIHono,
  deps: DefinitionDependencies & UserDependencies & { audit?: AuditRepository },
  auth: AuthConfig,
): void {
  app.openapi(getDefinitionRoute, async (c) => {
    const definition = await getDefinition(deps)
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    if (!actor) {
      return c.json(
        { version: definition.version, document: publicDefinitionDocument(definition.document) },
        200,
      )
    }
    return c.json(definition, 200)
  })

  // Shared response mapping for save / import / restore, which all
  // create a new definition version through the same change planning.
  const respondSave = async <R>(
    c: { json: (body: unknown, status: number) => R },
    actor: Actor | null,
    result: SaveDefinitionResult | { kind: 'notFound' },
    action: string,
  ) => {
    if (result.kind === 'unauthenticated') {
      return c.json({ message: 'Authentication is required' }, 401)
    }
    if (result.kind === 'forbidden') {
      return c.json({ message: 'Administrator role is required' }, 403)
    }
    if (result.kind === 'notFound') {
      return c.json({ message: 'No such definition version' }, 404)
    }
    if (result.kind === 'invalid') {
      return c.json(
        {
          message:
            result.prohibitions.length > 0
              ? 'This definition change is not allowed for the existing records.'
              : 'This definition change loses existing values. Confirm to proceed.',
          prohibitions: result.prohibitions,
          warnings: result.warnings,
        },
        400,
      )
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
    await recordAudit(deps, {
      actorId: actor?.id ?? null,
      action,
      targetType: 'definition',
      targetId: String(result.version),
      outcome: 'success',
    })
    return c.json({ version: result.version, document: result.document }, 200)
  }

  app.openapi(saveDefinitionRoute, async (c) => {
    const { expectedVersion, document, confirmWarnings } = c.req.valid('json')
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    const result = await saveDefinition(
      deps,
      actor,
      expectedVersion,
      document,
      confirmWarnings ?? false,
    )
    return respondSave(c as unknown as { json: (body: unknown, status: number) => never }, actor, result, 'definition.save')
  })

  app.openapi(exportDefinitionRoute, async (c) => {
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    const result = await exportDefinition(deps, actor)
    if (result.kind !== 'ok') {
      return respondSave(c as unknown as { json: (body: unknown, status: number) => never }, actor, result, 'definition.export')
    }
    await recordAudit(deps, {
      actorId: actor?.id ?? null,
      action: 'definition.export',
      targetType: 'definition',
      targetId: String(result.value.version),
      outcome: 'success',
    })
    return c.json(result.value, 200)
  })

  app.openapi(importDefinitionRoute, async (c) => {
    const { expectedVersion, document, confirmWarnings } = c.req.valid('json')
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    const result = await saveDefinition(
      deps,
      actor,
      expectedVersion,
      document,
      confirmWarnings ?? false,
    )
    return respondSave(c as unknown as { json: (body: unknown, status: number) => never }, actor, result, 'definition.import')
  })

  app.openapi(listHistoryRoute, async (c) => {
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    const result = await listDefinitionHistory(deps, actor)
    if (result.kind !== 'ok') {
      return respondSave(c as unknown as { json: (body: unknown, status: number) => never }, actor, result, 'definition.history')
    }
    return c.json({ versions: result.value }, 200)
  })

  app.openapi(restoreDefinitionRoute, async (c) => {
    const { version } = c.req.valid('param')
    const { expectedVersion, confirmWarnings } = c.req.valid('json')
    const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
    const result = await restoreDefinitionVersion(
      deps,
      actor,
      version,
      expectedVersion,
      confirmWarnings ?? false,
    )
    return respondSave(c as unknown as { json: (body: unknown, status: number) => never }, actor, result, 'definition.restore')
  })
}
