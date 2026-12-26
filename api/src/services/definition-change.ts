import type { RecordValues, RecordType, StoredRecord } from '../db/records.js'
import type {
  DefinitionDocument,
  FieldDefinition,
} from './definition-schema.js'

export interface DefinitionChangeIssue {
  recordType: RecordType
  fieldId: string
  code:
    | 'field_removed'
    | 'type_changed'
    | 'required_without_default'
    | 'choice_removed'
    | 'range_narrowed'
    | 'child_type_removed'
  message: string
  /** Records affected by this change. */
  affectedCount: number
}

export interface DefinitionChangePlan {
  /** Changes that must not be saved at all. */
  prohibitions: DefinitionChangeIssue[]
  /** Changes that lose existing data; saving needs explicit confirmation. */
  warnings: DefinitionChangeIssue[]
  /** Value rewrites to apply after the definition is saved. */
  rewrites: { id: string; values: RecordValues }[]
}

function isEmpty(value: RecordValues[string] | undefined): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  )
}

function exceeds(field: FieldDefinition, value: RecordValues[string] | undefined): boolean {
  if (isEmpty(value)) return false
  if (field.type === 'string' && typeof value === 'string') {
    return field.maxLength !== undefined && value.length > field.maxLength
  }
  if (field.type === 'number' && typeof value === 'number') {
    if (field.min !== undefined && value < field.min) return true
    if (field.max !== undefined && value > field.max) return true
    if (field.decimalPlaces !== undefined) {
      const factor = 10 ** field.decimalPlaces
      if (Math.abs(value * factor - Math.round(value * factor)) > 1e-9) return true
    }
  }
  return false
}

function narrowed(before: FieldDefinition, after: FieldDefinition): boolean {
  if (
    after.maxLength !== undefined &&
    (before.maxLength === undefined || after.maxLength < before.maxLength)
  ) {
    return true
  }
  if (after.min !== undefined && (before.min === undefined || after.min > before.min)) {
    return true
  }
  if (after.max !== undefined && (before.max === undefined || after.max < before.max)) {
    return true
  }
  if (
    after.decimalPlaces !== undefined &&
    (before.decimalPlaces === undefined || after.decimalPlaces < before.decimalPlaces)
  ) {
    return true
  }
  return false
}

/**
 * Judges a definition change against existing records (FR-DEF-04):
 * type changes and range narrowing over existing data are prohibited,
 * required-ification needs a default value, and field/choice removal
 * that loses values needs a warning confirmation. The returned
 * rewrites delete removed field values, empty removed choices and
 * fill required fields with their default.
 */
export function planDefinitionChange(
  before: DefinitionDocument,
  after: DefinitionDocument,
  records: StoredRecord[],
): DefinitionChangePlan {
  const prohibitions: DefinitionChangeIssue[] = []
  const warnings: DefinitionChangeIssue[] = []
  const rewritten = new Map<string, RecordValues>()
  const valuesOf = (record: StoredRecord): RecordValues => {
    let values = rewritten.get(record.id)
    if (!values) {
      values = { ...record.values }
      rewritten.set(record.id, values)
    }
    return values
  }

  for (const recordType of ['parent', 'child'] as const) {
    const beforeType = before.recordTypes[recordType]
    const afterType = after.recordTypes[recordType]
    const typed = records.filter((record) => record.recordType === recordType)
    if (beforeType && !afterType) {
      if (typed.length > 0) {
        prohibitions.push({
          recordType,
          fieldId: recordType,
          code: 'child_type_removed',
          message: 'The child record type cannot be removed while child records exist',
          affectedCount: typed.length,
        })
      }
      continue
    }
    if (!afterType) continue
    const beforeFields = new Map((beforeType?.fields ?? []).map((f) => [f.id, f]))
    const afterFields = new Map(afterType.fields.map((f) => [f.id, f]))

    for (const field of beforeType?.fields ?? []) {
      if (afterFields.has(field.id)) continue
      const affected = typed.filter((record) => !isEmpty(record.values[field.id]))
      if (affected.length > 0) {
        warnings.push({
          recordType,
          fieldId: field.id,
          code: 'field_removed',
          message:
            'Removing this field deletes its existing values; restoring the definition from history does not bring the values back',
          affectedCount: affected.length,
        })
      }
      for (const record of typed) {
        if (field.id in record.values) delete valuesOf(record)[field.id]
      }
    }

    for (const field of afterType.fields) {
      const previous = beforeFields.get(field.id)
      if (previous && previous.type !== field.type) {
        prohibitions.push({
          recordType,
          fieldId: field.id,
          code: 'type_changed',
          message: 'Changing a field type is not allowed; add a new field instead',
          affectedCount: typed.filter((r) => !isEmpty(r.values[field.id])).length,
        })
        continue
      }
      const becameRequired = field.required && !(previous?.required ?? false)
      if (becameRequired) {
        const empty = typed.filter((record) => isEmpty(record.values[field.id]))
        if (field.defaultValue === undefined || field.defaultValue === null) {
          if (empty.length > 0) {
            prohibitions.push({
              recordType,
              fieldId: field.id,
              code: 'required_without_default',
              message: 'Making a field required needs a default value',
              affectedCount: empty.length,
            })
          }
        } else {
          for (const record of empty) {
            valuesOf(record)[field.id] = field.defaultValue
          }
        }
      }
      if (previous && field.type === 'choice') {
        const kept = new Set((field.options ?? []).map((option) => option.id))
        for (const option of previous.options ?? []) {
          if (kept.has(option.id)) continue
          const affected = typed.filter((record) => record.values[field.id] === option.id)
          if (affected.length > 0) {
            warnings.push({
              recordType,
              fieldId: field.id,
              code: 'choice_removed',
              message: 'Removing this choice empties the value on existing records',
              affectedCount: affected.length,
            })
            for (const record of affected) valuesOf(record)[field.id] = null
          }
        }
      }
      if (previous && narrowed(previous, field)) {
        const affected = typed.filter((record) => exceeds(field, record.values[field.id]))
        if (affected.length > 0) {
          prohibitions.push({
            recordType,
            fieldId: field.id,
            code: 'range_narrowed',
            message: 'Existing values exceed the narrowed range',
            affectedCount: affected.length,
          })
        }
      }
    }
  }

  const rewrites = [...rewritten.entries()]
    .filter(([id, values]) => {
      const record = records.find((candidate) => candidate.id === id)
      return record && JSON.stringify(record.values) !== JSON.stringify(values)
    })
    .map(([id, values]) => ({ id, values }))
  return { prohibitions, warnings, rewrites }
}
