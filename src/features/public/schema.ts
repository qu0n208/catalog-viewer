import { z } from 'zod'

import { fieldDefinitionSchema } from '@/features/definition/schema'
import { recordValueSchema } from '@/features/records/schema'

export const publicRecordSchema = z.object({
  id: z.string(),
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
  fields: z.array(fieldDefinitionSchema),
  display: z.object({
    list: z.object({
      format: z.enum(['card', 'table', 'map', 'miniGraph', 'numericBar', 'tree']),
      fields: z.array(z.string()),
    }),
    detail: z.object({ fields: z.array(z.string()) }),
    searchFields: z.array(z.string()),
    filterFields: z.array(z.string()),
    sortFields: z.array(z.string()),
  }),
}

export const publicListSchema = z.object({
  ...publicSiteShape,
  records: z.array(publicRecordSchema),
})
export type PublicList = z.infer<typeof publicListSchema>

export const publicDetailSchema = z.object({
  ...publicSiteShape,
  record: publicRecordSchema,
})
export type PublicDetail = z.infer<typeof publicDetailSchema>

/** Data embedded by SSR so hydration renders the same tree. */
export type ViewerInitialData =
  | { kind: 'list'; data: PublicList }
  | { kind: 'detail'; data: PublicDetail }
  | { kind: 'notFound' }
