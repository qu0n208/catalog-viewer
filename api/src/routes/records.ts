import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi'
import { resolveActor, type AuthConfig } from '../services/auth.js'
import { fieldDefinitionSchema } from '../services/definition-schema.js'
import {
  getPublicRecord,
  getPublicSitemap,
  listPublicRecords,
} from '../services/public-records.js'
import {
  changeRecordStatus,
  createRecord,
  getRecord,
  listExistingTags,
  listRecordHistory,
  listRecords,
  restoreRecordVersion,
  updateRecord,
  type RecordDependencies,
  type RecordStatusAction,
} from '../services/records.js'
import type { UserDependencies } from '../services/users.js'
import { recordAudit, type AuditRepository } from '../db/audit.js'

const recordValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.array(z.object({ key: z.string(), alt: z.string() })),
  z.object({ latitude: z.number(), longitude: z.number() }),
  z.null(),
])

const recordValuesSchema = z.record(z.string(), recordValueSchema)

const recordSchema = z
  .object({
    id: z.string(),
    recordType: z.enum(['parent', 'child']),
    parentId: z.string().nullable(),
    status: z.enum(['draft', 'published', 'unpublished', 'deleted']),
    values: recordValuesSchema,
    version: z.number().int().min(1),
    createdBy: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi('Record')

const saveRecordRequestSchema = z
  .object({
    values: recordValuesSchema,
    recordType: z.enum(['parent', 'child']).optional(),
    parentId: z.string().nullable().optional(),
    // Version the edit form was opened at; a mismatch conflicts.
    expectedVersion: z.number().int().min(1).optional(),
  })
  .openapi('SaveRecordRequest')

const errorSchema = z
  .object({
    message: z.string(),
    issues: z
      .array(
        z.object({
          fieldId: z.string(),
          code: z.string(),
          message: z.string(),
        }),
      )
      .optional(),
  })
  .openapi('RecordError')

const publicRecordSchema = z
  .object({
    id: z.string(),
    recordType: z.enum(['parent', 'child']),
    parentId: z.string().nullable(),
    values: recordValuesSchema,
    updatedAt: z.string(),
  })
  .openapi('PublicRecord')

const publicSiteSchema = {
  site: z.object({
    name: z.string(),
    description: z.string(),
    searchInflow: z.boolean(),
  }),
  parentLabel: z.string(),
  childLabel: z.string().nullable(),
  fields: z.array(fieldDefinitionSchema),
  parentFields: z.array(fieldDefinitionSchema),
  childFields: z.array(fieldDefinitionSchema),
  display: z.object({
    list: z.object({
      format: z.enum(['card', 'table', 'map', 'miniGraph', 'numericBar', 'tree']),
      fields: z.array(z.string()),
    }),
    detail: z.object({
      fields: z.array(z.string()),
      graph: z.enum(['none', 'radar', 'bar', 'pie']),
    }),
    searchFields: z.array(z.string()),
    filterFields: z.array(z.string()),
    sortFields: z.array(z.string()),
  }),
}

const publicListSchema = z
  .object({
    ...publicSiteSchema,
    records: z.array(publicRecordSchema),
    children: z.array(publicRecordSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
  .openapi('PublicRecordList')

const publicDetailSchema = z
  .object({
    ...publicSiteSchema,
    record: publicRecordSchema,
    children: z.array(publicRecordSchema),
    parent: publicRecordSchema.nullable(),
  })
  .openapi('PublicRecordDetail')

const forbidden = {
  content: { 'application/json': { schema: errorSchema } },
  description: 'The editor scope does not allow this operation on this record',
} as const
const unauthorized = {
  content: { 'application/json': { schema: errorSchema } },
  description: 'Authentication is required',
} as const
const invalid = {
  content: { 'application/json': { schema: errorSchema } },
  description: 'Values do not match the current definition; reload and retry',
} as const
const notFound = {
  content: { 'application/json': { schema: errorSchema } },
  description: 'Record not found',
} as const
const conflict = {
  content: { 'application/json': { schema: errorSchema } },
  description: 'The transition is not allowed from the current status',
} as const

const createRecordRoute = createRoute({
  method: 'post',
  path: '/records',
  request: {
    body: { content: { 'application/json': { schema: saveRecordRequestSchema } }, required: true },
  },
  responses: {
    201: { content: { 'application/json': { schema: recordSchema } }, description: 'Created as a draft' },
    400: invalid,
    401: unauthorized,
    403: forbidden,
  },
})

const listRecordsRoute = createRoute({
  method: 'get',
  path: '/records',
  request: {
    query: z.object({
      status: z.enum(['draft', 'published', 'unpublished', 'deleted']).optional(),
      recordType: z.enum(['parent', 'child']).optional(),
      parentId: z.string().optional(),
      page: z.coerce.number().int().min(1).max(10000).optional(),
      pageSize: z.coerce.number().int().min(1).max(100).optional(),
    }),
  },
  responses: {
    200: { content: { 'application/json': { schema: z.object({ records: z.array(recordSchema), total: z.number().int().min(0), page: z.number().int().min(1), pageSize: z.number().int().min(1) }) } }, description: 'Records, newest first, paged (default 20, at most 100)' },
    401: unauthorized,
    403: forbidden,
  },
})


const listTagsRoute = createRoute({
  method: 'get',
  path: '/records/tags',
  request: { query: z.object({ recordType: z.enum(['parent', 'child']).optional() }) },
  responses: {
    200: { content: { 'application/json': { schema: z.object({ tags: z.record(z.string(), z.array(z.object({ value: z.string(), count: z.number().int().min(1) }))) }) } }, description: 'Existing tag candidates per tags field, usage count desc then name, at most 100 each' },
    400: invalid,
    401: unauthorized,
  },
})

const getRecordRoute = createRoute({
  method: 'get',
  path: '/records/{id}',
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: { content: { 'application/json': { schema: recordSchema } }, description: 'The record' },
    401: unauthorized,
    403: forbidden,
    404: notFound,
  },
})

const updateRecordRoute = createRoute({
  method: 'put',
  path: '/records/{id}',
  request: {
    params: z.object({ id: z.string() }),
    body: { content: { 'application/json': { schema: saveRecordRequestSchema } }, required: true },
  },
  responses: {
    200: { content: { 'application/json': { schema: recordSchema } }, description: 'Updated' },
    400: invalid,
    401: unauthorized,
    403: forbidden,
    404: notFound,
    409: conflict,
  },
})


function statusRoute(action: RecordStatusAction, description: string) {
  return createRoute({
    method: 'post',
    path: `/records/{id}/${action}`,
    request: { params: z.object({ id: z.string() }) },
    responses: {
      200: { content: { 'application/json': { schema: recordSchema } }, description },
      400: invalid,
      401: unauthorized,
    403: forbidden,
      404: notFound,
      409: conflict,
    },
  })
}

const publishRecordRoute = statusRoute('publish', 'Published after re-validation')
const unpublishRecordRoute = statusRoute('unpublish', 'Unpublished')
const deleteRecordRoute = statusRoute('delete', 'Logically deleted')
const recoverRecordRoute = statusRoute(
  'recover',
  'Recovered to the pre-delete version; a parent recovers its children too',
)

const historyEntrySchema = z
  .object({
    recordId: z.string(),
    version: z.number().int().min(1),
    recordType: z.enum(['parent', 'child']),
    parentId: z.string().nullable(),
    status: z.enum(['draft', 'published', 'unpublished', 'deleted']),
    values: recordValuesSchema,
    createdBy: z.string(),
    createdAt: z.string(),
  })
  .openapi('RecordHistoryEntry')

const listHistoryRoute = createRoute({
  method: 'get',
  path: '/records/{id}/history',
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      content: {
        'application/json': {
          schema: z.object({ history: z.array(historyEntrySchema) }),
        },
      },
      description: 'Saved versions, newest first (latest 20)',
    },
    401: unauthorized,
    403: forbidden,
    404: notFound,
  },
})

const restoreVersionRoute = createRoute({
  method: 'post',
  path: '/records/{id}/history/{version}/restore',
  request: {
    params: z.object({
      id: z.string(),
      version: z.coerce.number().int().min(1),
    }),
  },
  responses: {
    200: {
      content: { 'application/json': { schema: recordSchema } },
      description: 'Past version re-applied as a new version',
    },
    401: unauthorized,
    403: forbidden,
    404: notFound,
    409: conflict,
  },
})

const listPublicRecordsRoute = createRoute({
  method: 'get',
  path: '/public/records',
  request: {
    query: z.object({
      q: z.string().max(200).optional(),
      // Repeatable `fieldId:value` entries, combined with AND.
      // Numeric fields also accept `fieldId:min..max`.
      // Per-field `f_<fieldId>=value` parameters are accepted as well
      // (the viewer form uses them); they are read from the raw URL.
      filter: z.union([z.string().max(500), z.array(z.string().max(500)).max(50)]).optional(),
      sort: z.string().max(64).optional(),
      order: z.enum(['asc', 'desc']).optional(),
      page: z.coerce.number().int().min(1).max(10000).optional(),
      pageSize: z.coerce.number().int().min(1).max(100).optional(),
    }),
  },
  responses: {
    200: {
      content: { 'application/json': { schema: publicListSchema } },
      description:
        'Published parent records with keyword search, AND filters, sorting (empty values last) and paging',
    },
  },
})

const getPublicRecordRoute = createRoute({
  method: 'get',
  path: '/public/records/{id}',
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      content: { 'application/json': { schema: publicDetailSchema } },
      description: 'The published record',
    },
    404: notFound,
  },
})

const publicSitemapSchema = z
  .object({
    searchInflow: z.boolean(),
    entries: z.array(z.object({ id: z.string(), updatedAt: z.string() })),
  })
  .openapi('PublicSitemap')

const getPublicSitemapRoute = createRoute({
  method: 'get',
  path: '/public/sitemap',
  responses: {
    200: {
      content: { 'application/json': { schema: publicSitemapSchema } },
      description:
        'Published record ids for the sitemap; empty when search inflow is off',
    },
  },
})

export function registerRecordRoutes(
  app: OpenAPIHono,
  deps: RecordDependencies & UserDependencies & { audit?: AuditRepository },
  auth: AuthConfig,
): void {
  app.openapi(createRecordRoute, async (c) => {
    const input = c.req.valid('json')
    const result = await createRecord(deps, await resolveActor(auth, deps.users, c.req.raw.headers), input)
    if (result.kind === 'unauthenticated') return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'forbidden') return c.json({ message: 'Forbidden' }, 403)
    if (result.kind === 'invalid') return c.json({ message: 'Values do not match the current definition. Reload and retry.', issues: result.issues }, 400)
    if (result.kind !== 'ok') throw new Error('unreachable')
    return c.json(result.record, 201)
  })

  app.openapi(listRecordsRoute, async (c) => {
    const filter = c.req.valid('query')
    const result = await listRecords(deps, await resolveActor(auth, deps.users, c.req.raw.headers), filter)
    if (result.kind !== 'ok') {
      return c.json({ message: 'Authentication is required' }, 401)
    }
    return c.json(
      { records: result.records, total: result.total, page: result.page, pageSize: result.pageSize },
      200,
    )
  })


  // Registered before /records/{id} so "tags" is not read as an id.
  app.openapi(listTagsRoute, async (c) => {
    const { recordType } = c.req.valid('query')
    const result = await listExistingTags(deps, await resolveActor(auth, deps.users, c.req.raw.headers), recordType ?? 'parent')
    if (result.kind === 'unauthenticated') return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'invalid') return c.json({ message: 'Unknown record type', issues: result.issues }, 400)
    return c.json({ tags: result.tags }, 200)
  })

  app.openapi(getRecordRoute, async (c) => {
    const { id } = c.req.valid('param')
    const result = await getRecord(deps, await resolveActor(auth, deps.users, c.req.raw.headers), id)
    if (result.kind === 'unauthenticated') return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'forbidden') return c.json({ message: 'Forbidden' }, 403)
    if (result.kind !== 'ok') return c.json({ message: 'Record not found' }, 404)
    return c.json(result.record, 200)
  })

  app.openapi(updateRecordRoute, async (c) => {
    const { id } = c.req.valid('param')
    const { values, expectedVersion } = c.req.valid('json')
    const result = await updateRecord(
      deps,
      await resolveActor(auth, deps.users, c.req.raw.headers),
      id,
      values,
      expectedVersion,
    )
    if (result.kind === 'unauthenticated') return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'forbidden') return c.json({ message: 'Forbidden' }, 403)
    if (result.kind === 'invalid') return c.json({ message: 'Values do not match the current definition. Reload and retry.', issues: result.issues }, 400)
    if (result.kind === 'not_found') return c.json({ message: 'Record not found' }, 404)
    if (result.kind === 'conflict')
      return c.json(
        { message: 'The record was updated by someone else. Reload and retry.' },
        409,
      )
    if (result.kind !== 'ok') throw new Error('unreachable')
    return c.json(result.record, 200)
  })

  app.openapi(listHistoryRoute, async (c) => {
    const { id } = c.req.valid('param')
    const result = await listRecordHistory(deps, await resolveActor(auth, deps.users, c.req.raw.headers), id)
    if (result.kind === 'unauthenticated')
      return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'forbidden') return c.json({ message: 'Forbidden' }, 403)
    if (result.kind !== 'ok') return c.json({ message: 'Record not found' }, 404)
    return c.json({ history: result.history }, 200)
  })

  app.openapi(restoreVersionRoute, async (c) => {
    const { id, version } = c.req.valid('param')
    const result = await restoreRecordVersion(
      deps,
      await resolveActor(auth, deps.users, c.req.raw.headers),
      id,
      version,
    )
    if (result.kind === 'unauthenticated')
      return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'forbidden') return c.json({ message: 'Forbidden' }, 403)
    if (result.kind === 'conflict')
      return c.json(
        { message: 'This version cannot be restored in the current state' },
        409,
      )
    if (result.kind !== 'ok') return c.json({ message: 'Record not found' }, 404)
    return c.json(result.record, 200)
  })

  const statusHandler =
    (action: RecordStatusAction) =>
    async (c: {
      req: { valid: (target: 'param') => { id: string }; raw: { headers: Headers } }
      json: (body: unknown, status: number) => Response
    }) => {
      const { id } = c.req.valid('param')
      const actor = await resolveActor(auth, deps.users, c.req.raw.headers)
      const result = await changeRecordStatus(deps, actor, id, action)
      if (result.kind === 'ok') {
        await recordAudit(deps, {
          actorId: actor?.id ?? null,
          action: `record.${action}`,
          targetType: 'record',
          targetId: id,
          outcome: 'success',
        })
      }
      if (result.kind === 'unauthenticated')
        return c.json({ message: 'Authentication is required' }, 401)
      if (result.kind === 'forbidden') return c.json({ message: 'Forbidden' }, 403)
      if (result.kind === 'invalid')
        return c.json(
          {
            message: 'Values do not match the current definition. Reload and retry.',
            issues: result.issues,
          },
          400,
        )
      if (result.kind === 'not_found') return c.json({ message: 'Record not found' }, 404)
      if (result.kind === 'conflict')
        return c.json({ message: 'Transition not allowed from the current status' }, 409)
      return c.json(result.record, 200)
    }

  app.openapi(publishRecordRoute, statusHandler('publish') as never)
  app.openapi(unpublishRecordRoute, statusHandler('unpublish') as never)
  app.openapi(deleteRecordRoute, statusHandler('delete') as never)
  app.openapi(recoverRecordRoute, statusHandler('recover') as never)

  app.openapi(listPublicRecordsRoute, async (c) => {
    const query = c.req.valid('query')
    const filters: { fieldId: string; value: string }[] = []
    const entries = query.filter === undefined ? [] : [query.filter].flat()
    for (const entry of entries) {
      const separator = entry.indexOf(':')
      if (separator <= 0) continue
      filters.push({
        fieldId: entry.slice(0, separator),
        value: entry.slice(separator + 1),
      })
    }
    for (const [key, value] of new URL(c.req.url).searchParams) {
      if (key.startsWith('f_') && value !== '') {
        filters.push({ fieldId: key.slice(2), value })
      }
    }
    return c.json(
      await listPublicRecords(deps, {
        q: query.q,
        filters,
        sort: query.sort,
        order: query.order,
        page: query.page,
        pageSize: query.pageSize,
      }),
      200,
    )
  })

  app.openapi(getPublicSitemapRoute, async (c) => {
    return c.json(await getPublicSitemap(deps), 200)
  })

  app.openapi(getPublicRecordRoute, async (c) => {
    const { id } = c.req.valid('param')
    const detail = await getPublicRecord(deps, id)
    if (!detail) return c.json({ message: 'Record not found' }, 404)
    return c.json(detail, 200)
  })
}
