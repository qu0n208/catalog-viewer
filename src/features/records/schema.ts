import { z } from 'zod'

export const recordValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
  z.array(z.object({ key: z.string(), alt: z.string() })),
  z.object({ latitude: z.number(), longitude: z.number() }),
  z.null(),
])
export type RecordValue = z.infer<typeof recordValueSchema>

// Keep in sync with IMAGE_KEY_PATTERN in api/src/services/images.ts.
// Record values are untrusted input, so a key is only ever placed in an
// img src after matching this pattern.
export const imageKeyPattern = /^img-[0-9a-f-]{36}\.(jpg|png|webp)$/
export function isImageKey(key: string): boolean {
  return imageKeyPattern.test(key)
}
export type RecordValues = Record<string, RecordValue>
export interface LocationValue {
  latitude: number
  longitude: number
}
export function isLocationValue(value: RecordValue | undefined): value is LocationValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'latitude' in value &&
    'longitude' in value &&
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    value.longitude >= -180 &&
    value.longitude <= 180
  )
}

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

export const recordListSchema = z.object({
  records: z.array(recordSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
})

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

export const tagSuggestionsSchema = z.object({
  tags: z.record(z.string(), z.array(z.object({ value: z.string(), count: z.number().int().min(1) }))),
})
export type TagSuggestions = z.infer<typeof tagSuggestionsSchema>['tags']
