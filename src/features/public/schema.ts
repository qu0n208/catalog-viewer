import { z } from 'zod'

import { fieldDefinitionSchema } from '@/features/definition/schema'
import { recordValueSchema } from '@/features/records/schema'

export const publicRecordSchema = z.object({
  id: z.string(),
  recordType: z.enum(['parent', 'child']),
  parentId: z.string().nullable(),
  values: z.record(z.string(), recordValueSchema),
  updatedAt: z.string(),
})
export type PublicRecord = z.infer<typeof publicRecordSchema>

const publicSiteShape = {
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
      graph: z.enum(['none', 'radar', 'bar', 'pie']).default('bar'),
    }),
    searchFields: z.array(z.string()),
    filterFields: z.array(z.string()),
    sortFields: z.array(z.string()),
  }),
}

export const publicListSchema = z.object({
  ...publicSiteShape,
  records: z.array(publicRecordSchema),
  children: z.array(publicRecordSchema).default([]),
  total: z.number().int().min(0).default(0),
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).default(20),
})
export type PublicList = z.infer<typeof publicListSchema>

export const publicDetailSchema = z.object({
  ...publicSiteShape,
  record: publicRecordSchema,
  children: z.array(publicRecordSchema),
  parent: publicRecordSchema.nullable(),
})
export type PublicDetail = z.infer<typeof publicDetailSchema>

/** Data embedded by SSR so hydration renders the same tree. */
export type ViewerInitialData =
  | { kind: 'list'; data: PublicList }
  | { kind: 'detail'; data: PublicDetail }
  | { kind: 'notFound' }
