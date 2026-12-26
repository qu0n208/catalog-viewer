import { z } from 'zod'

export const recordValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.null(),
])
export type RecordValue = z.infer<typeof recordValueSchema>
export type RecordValues = Record<string, RecordValue>

export const recordStatusSchema = z.enum(['draft', 'published', 'unpublished', 'deleted'])
export type RecordStatus = z.infer<typeof recordStatusSchema>

export const recordSchema = z.object({
  id: z.string(),
  status: recordStatusSchema,
  values: z.record(z.string(), recordValueSchema),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type CatalogRecord = z.infer<typeof recordSchema>

export const recordListSchema = z.object({ records: z.array(recordSchema) })
