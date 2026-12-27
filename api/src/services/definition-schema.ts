import { z } from '@hono/zod-openapi'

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

const idSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'id must be alphanumeric, hyphen or underscore')

const choiceOptionSchema = z.object({
  id: idSchema,
  label: z.string().min(1).max(200),
})

export const fieldDefinitionSchema = z
  .object({
    id: idSchema,
    label: z.string().min(1).max(200),
    type: fieldTypeSchema,
    required: z.boolean().default(false),
    visibleToViewer: z.boolean().default(true),
    order: z.number().int().min(0).default(0),
    defaultValue: z
      .union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()])
      .optional(),
    // Type-specific validation settings; only the ones matching `type`
    // are meaningful, the rest are ignored by consumers.
    maxLength: z.number().int().min(1).max(100_000).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    decimalPlaces: z.number().int().min(0).max(10).optional(),
    unit: z.string().max(50).optional(),
    // Numeric input method; absent means ordinary numeric input for
    // compatibility with definitions saved before this setting existed.
    inputMethod: z.enum(['input', 'slider', 'stepSelect']).optional(),
    // Increment for slider/stepSelect, independent of decimalPlaces.
    step: z.number().positive().optional(),
    options: z.array(choiceOptionSchema).max(200).optional(),
    displayFormat: z.enum(['datetime', 'date']).optional(),
    maxCount: z.number().int().min(1).max(100).optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type === 'choice') {
      if (!field.options || field.options.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['options'],
          message: 'choice fields need at least one option',
        })
      } else {
        const ids = new Set(field.options.map((option) => option.id))
        if (ids.size !== field.options.length) {
          ctx.addIssue({
            code: 'custom',
            path: ['options'],
            message: 'option ids must be unique within a field',
          })
        }
      }
    }
    if (
      field.type === 'number' &&
      field.min !== undefined &&
      field.max !== undefined &&
      field.min > field.max
    ) {
      ctx.addIssue({ code: 'custom', path: ['min'], message: 'min must not exceed max' })
    }
    if (
      field.type === 'number' &&
      (field.inputMethod === 'slider' || field.inputMethod === 'stepSelect')
    ) {
      if (field.min === undefined || field.max === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['inputMethod'],
          message: 'slider and stepSelect need both min and max',
        })
      } else if (field.step !== undefined && (field.max - field.min) / field.step > 1000) {
        ctx.addIssue({
          code: 'custom',
          path: ['step'],
          message: 'step produces more than 1000 increments',
        })
      }
    }
  })

export type FieldDefinition = z.infer<typeof fieldDefinitionSchema>

const recordTypeSchema = z.object({
  label: z.string().min(1).max(200),
  fields: z.array(fieldDefinitionSchema).max(200),
})

export type RecordTypeDefinition = z.infer<typeof recordTypeSchema>

function checkFieldIds(
  recordType: RecordTypeDefinition,
  path: (string | number)[],
  ctx: z.RefinementCtx,
): void {
  const ids = new Set(recordType.fields.map((field) => field.id))
  if (ids.size !== recordType.fields.length) {
    ctx.addIssue({
      code: 'custom',
      path: [...path, 'fields'],
      message: 'field ids must be unique within a record type',
    })
  }
}

/**
 * The metadata definition document: a single versioned document that is
 * the source of truth for data/display definitions. Secrets and IdP
 * connection settings never belong here (deploy-time configuration).
 * The `version` is managed by the server on save; clients send the
 * version they based their edit on as `expectedVersion` instead.
 */
export const definitionDocumentBaseSchema = z.object({
    schemaVersion: z.literal(1),
    site: z.object({
      name: z.string().max(200).default(''),
      description: z.string().max(2000).default(''),
      searchInflow: z.boolean().default(true),
    }),
    // Operations settings chosen by the administrator; absent in
    // definitions saved before this setting existed (weekly default).
    operations: z
      .object({
        backupFrequency: z.enum(['weekly', 'daily']).default('weekly'),
      })
      .default({ backupFrequency: 'weekly' }),
    permissions: z.object({
      editorScope: z.enum(['all', 'own']).default('all'),
      // Reserved for a future split of the delete scope; when absent the
      // delete scope follows editorScope.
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
            // Chart for the record's numeric fields on the detail page.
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

export const definitionDocumentSchema = definitionDocumentBaseSchema
  .superRefine((document, ctx) => {
    checkFieldIds(document.recordTypes.parent, ['recordTypes', 'parent'], ctx)
    if (document.recordTypes.child) {
      checkFieldIds(document.recordTypes.child, ['recordTypes', 'child'], ctx)
    }
    // Display/search references must point at defined parent fields.
    const parentFieldIds = new Set(document.recordTypes.parent.fields.map((field) => field.id))
    const references: [string, string[]][] = [
      ['display.list.fields', document.display.list.fields],
      ['display.detail.fields', document.display.detail.fields],
      ['display.searchFields', document.display.searchFields],
      ['display.filterFields', document.display.filterFields],
      ['display.sortFields', document.display.sortFields],
    ]
    for (const [path, refs] of references) {
      for (const ref of refs) {
        if (!parentFieldIds.has(ref)) {
          ctx.addIssue({
            code: 'custom',
            path: path.split('.'),
            message: `unknown field reference: ${ref}`,
          })
        }
      }
    }
  })
  .openapi('DefinitionDocument')

export type DefinitionDocument = z.infer<typeof definitionDocumentSchema>

export function defaultDefinitionDocument(): DefinitionDocument {
  return {
    schemaVersion: 1,
    site: { name: '', description: '', searchInflow: true },
    operations: { backupFrequency: 'weekly' },
    permissions: { editorScope: 'all' },
    recordTypes: {
      parent: { label: '親レコード', fields: [] },
    },
    display: {
      list: { format: 'card', fields: [] },
      detail: { fields: [], graph: 'bar' },
      searchFields: [],
      filterFields: [],
      sortFields: [],
    },
  }
}
