import { z } from 'zod'

export const itemSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  createdAt: z.string(),
})

export type Item = z.infer<typeof itemSchema>

export const itemListSchema = z.object({
  items: z.array(itemSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
})
export type ItemList = z.infer<typeof itemListSchema>

// Validation messages are i18n catalog keys; the form translates
// them at render time (see item-form.tsx), so the schema stays
// locale-independent and can also validate API payloads.
export const itemInputSchema = z.object({
  title: z
    .string()
    .min(1, 'validation.titleRequired')
    .max(100, 'validation.titleTooLong'),
  description: z.string().max(500, 'validation.descriptionTooLong'),
})

export type ItemInput = z.infer<typeof itemInputSchema>
