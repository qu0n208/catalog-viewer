import { z } from 'zod'

export const recordValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.array(z.object({ key: z.string(), alt: z.string() })),
  z.null(),
])
export type RecordValue = z.infer<typeof recordValueSchema>
export type RecordValues = Record<string, RecordValue>

export const recordStatusSchema = z.enum(['draft', 'published', 'unpublished', 'deleted'])
export type RecordStatus = z.infer<typeof recordStatusSchema>

export const recordTypeSchema = z.enum(['parent', 'child'])
export type RecordType = z.infer<typeof recordTypeSchema>

export const recordSchema = z.object({
  id: z.string(),
  recordType: recordTypeSchema,
  parentId: z.string().nullable(),
  status: recordStatusSchema,
  values: z.record(z.string(), recordValueSchema),
  version: z.number().int().min(1),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type CatalogRecord = z.infer<typeof recordSchema>

export const recordListSchema = z.object({ records: z.array(recordSchema) })

export const recordHistoryEntrySchema = z.object({
  recordId: z.string(),
  version: z.number().int().min(1),
  recordType: recordTypeSchema,
  parentId: z.string().nullable(),
  status: recordStatusSchema,
  values: z.record(z.string(), recordValueSchema),
  createdBy: z.string(),
  createdAt: z.string(),
})
export type RecordHistoryEntry = z.infer<typeof recordHistoryEntrySchema>

export const recordHistorySchema = z.object({
  history: z.array(recordHistoryEntrySchema),
})
