import { z } from 'zod'

/**
 * Client-side mirror of the API definition document schema
 * (api/src/services/definition-schema.ts). The API re-validates on
 * save; this schema validates responses and the edit form.
 */
export const fieldTypeSchema = z.enum([
  'string',
  'number',
  'boolean',
  'choice',
  'datetime',
  'tags',
  'image',
  'location',
])
export type FieldType = z.infer<typeof fieldTypeSchema>

const idSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/)

export const fieldDefinitionSchema = z.object({
  id: idSchema,
  label: z.string().min(1).max(200),
  type: fieldTypeSchema,
  required: z.boolean().default(false),
  visibleToViewer: z.boolean().default(true),
  order: z.number().int().min(0).default(0),
  defaultValue: z
    .union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()])
    .optional(),
  maxLength: z.number().int().min(1).max(100_000).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  decimalPlaces: z.number().int().min(0).max(10).optional(),
  unit: z.string().max(50).optional(),
  inputMethod: z.enum(['input', 'slider', 'stepSelect']).optional(),
  step: z.number().positive().optional(),
  options: z
    .array(z.object({ id: idSchema, label: z.string().min(1).max(200) }))
    .max(200)
    .optional(),
  displayFormat: z.enum(['datetime', 'date']).optional(),
  maxCount: z.number().int().min(1).max(100).optional(),
})
export type FieldDefinition = z.infer<typeof fieldDefinitionSchema>

export const recordTypeSchema = z.object({
  label: z.string().min(1, 'definition.parentLabelRequired').max(200),
  fields: z.array(fieldDefinitionSchema).max(200),
})
export type RecordTypeDefinition = z.infer<typeof recordTypeSchema>

export const definitionDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  site: z.object({
    name: z.string().max(200).default(''),
    description: z.string().max(2000).default(''),
    searchInflow: z.boolean().default(true),
  }),
  operations: z
    .object({ backupFrequency: z.enum(['weekly', 'daily']).default('weekly') })
    .default({ backupFrequency: 'weekly' }),
  permissions: z.object({
    editorScope: z.enum(['all', 'own']).default('all'),
    deleteScope: z.enum(['all', 'own']).optional(),
  }),
  recordTypes: z.object({
    parent: recordTypeSchema,
    child: recordTypeSchema.optional(),
  }),
  display: z
    .object({
      list: z
        .object({
          format: z
            .enum(['card', 'table', 'map', 'miniGraph', 'numericBar', 'tree'])
            .default('card'),
          fields: z.array(idSchema).default([]),
        })
        .default({ format: 'card', fields: [] }),
      detail: z
        .object({
          fields: z.array(idSchema).default([]),
          graph: z.enum(['none', 'radar', 'bar', 'pie']).default('bar'),
        })
        .default({ fields: [], graph: 'bar' }),
      searchFields: z.array(idSchema).default([]),
      filterFields: z.array(idSchema).default([]),
      sortFields: z.array(idSchema).default([]),
    })
    .default({
      list: { format: 'card', fields: [] },
      detail: { fields: [], graph: 'bar' },
      searchFields: [],
      filterFields: [],
      sortFields: [],
    }),
})
export type DefinitionDocument = z.infer<typeof definitionDocumentSchema>

export const definitionResponseSchema = z.object({
  version: z.number().int().min(0),
  document: definitionDocumentSchema,
})
export type DefinitionResponse = z.infer<typeof definitionResponseSchema>

export function newFieldId(): string {
  return `field-${crypto.randomUUID().slice(0, 8)}`
}

export function newOptionId(): string {
  return `option-${crypto.randomUUID().slice(0, 8)}`
}

export function emptyField(): FieldDefinition {
  return {
    id: newFieldId(),
    label: '',
    type: 'string',
    required: false,
    visibleToViewer: true,
    order: 0,
  }
}
