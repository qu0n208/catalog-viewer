import { createRoute, z, type OpenAPIHono } from '@hono/zod-openapi'
import { resolveActor, type AuthConfig } from '../services/auth.js'
import {
  createRecord,
  getRecord,
  listRecords,
  updateRecord,
  type RecordDependencies,
} from '../services/records.js'

const recordValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.null(),
])

const recordValuesSchema = z.record(z.string(), recordValueSchema)

const recordSchema = z
  .object({
    id: z.string(),
    status: z.enum(['draft', 'published', 'unpublished', 'deleted']),
    values: recordValuesSchema,
    createdBy: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi('Record')

const saveRecordRequestSchema = z
  .object({ values: recordValuesSchema })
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
  },
})

const listRecordsRoute = createRoute({
  method: 'get',
  path: '/records',
  request: {
    query: z.object({
      status: z.enum(['draft', 'published', 'unpublished', 'deleted']).optional(),
    }),
  },
  responses: {
    200: { content: { 'application/json': { schema: z.object({ records: z.array(recordSchema) }) } }, description: 'Records, newest first' },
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
    404: notFound,
  },
})


export function registerRecordRoutes(
  app: OpenAPIHono,
  deps: RecordDependencies,
  auth: AuthConfig,
): void {
  app.openapi(createRecordRoute, async (c) => {
    const { values } = c.req.valid('json')
    const result = await createRecord(deps, resolveActor(auth, c.req.raw.headers), values)
    if (result.kind === 'forbidden') return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'invalid') return c.json({ message: 'Values do not match the current definition. Reload and retry.', issues: result.issues }, 400)
    if (result.kind !== 'ok') throw new Error('unreachable')
    return c.json(result.record, 201)
  })

  app.openapi(listRecordsRoute, async (c) => {
    const { status } = c.req.valid('query')
    const result = await listRecords(deps, resolveActor(auth, c.req.raw.headers), status)
    if (result.kind !== 'ok') {
      return c.json({ message: 'Authentication is required' }, 401)
    }
    return c.json({ records: result.records }, 200)
  })

  app.openapi(getRecordRoute, async (c) => {
    const { id } = c.req.valid('param')
    const result = await getRecord(deps, resolveActor(auth, c.req.raw.headers), id)
    if (result.kind === 'forbidden') return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'not_found' || result.kind === 'invalid') return c.json({ message: 'Record not found' }, 404)
    return c.json(result.record, 200)
  })

  app.openapi(updateRecordRoute, async (c) => {
    const { id } = c.req.valid('param')
    const { values } = c.req.valid('json')
    const result = await updateRecord(deps, resolveActor(auth, c.req.raw.headers), id, values)
    if (result.kind === 'forbidden') return c.json({ message: 'Authentication is required' }, 401)
    if (result.kind === 'invalid') return c.json({ message: 'Values do not match the current definition. Reload and retry.', issues: result.issues }, 400)
    if (result.kind === 'not_found') return c.json({ message: 'Record not found' }, 404)
    return c.json(result.record, 200)
  })
}
