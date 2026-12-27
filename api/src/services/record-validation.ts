import type { RecordValues } from '../db/records.js'
import type { FieldDefinition } from './definition-schema.js'
import { DEFAULT_MAX_IMAGES, IMAGE_KEY_PATTERN } from './images.js'

/** Tag limits (see docs/design/operations.md). */
export const MAX_TAGS_PER_FIELD = 20
export const MAX_TAG_LENGTH = 50

export interface RecordValidationIssue {
  fieldId: string
  code:
    | 'unknown_field'
    | 'invalid_type'
    | 'out_of_range'
    | 'too_long'
    | 'invalid_choice'
    | 'required'
    | 'invalid_parent'
    | 'unknown_record_type'
  message: string
}

/**
 * Validates record values against the latest field definitions for its record type.
 * Unknown fields are rejected so stored data always stays within the
 * definition; the caller should prompt a reload because the definition
 * may have changed after the form was rendered. Required fields are
 * only checked when `requireRequired` is set (publish time and edits
 * to published records): drafts may be incomplete. Missing or null
 * values are otherwise allowed for every type.
 */
export function validateRecordValues(
  fields: FieldDefinition[],
  values: RecordValues,
  options: { requireRequired?: boolean } = {},
): RecordValidationIssue[] {
  const issues: RecordValidationIssue[] = []
  const byId = new Map(fields.map((field) => [field.id, field]))

  for (const [fieldId, value] of Object.entries(values)) {
    const field = byId.get(fieldId)
    if (!field) {
      issues.push({
        fieldId,
        code: 'unknown_field',
        message: 'Field is not in the current definition. Reload and retry.',
      })
      continue
    }
    if (value === null || value === undefined) continue
    issues.push(...validateValue(field, value))
  }
  if (options.requireRequired) {
    for (const field of fields) {
      if (!field.required) continue
      const value = values[field.id]
      const empty =
        value === null ||
        value === undefined ||
        (typeof value === 'string' && value.trim() === '') ||
        (Array.isArray(value) && value.length === 0)
      if (empty) {
        issues.push({ fieldId: field.id, code: 'required', message: 'Required' })
      }
    }
  }
  return issues
}

function invalid(field: FieldDefinition, message: string): RecordValidationIssue[] {
  return [{ fieldId: field.id, code: 'invalid_type', message }]
}

function validateValue(
  field: FieldDefinition,
  value: Exclude<RecordValues[string], null>,
): RecordValidationIssue[] {
  switch (field.type) {
    case 'string': {
      if (typeof value !== 'string') return invalid(field, 'Expected a string')
      if (field.maxLength !== undefined && value.length > field.maxLength) {
        return [
          {
            fieldId: field.id,
            code: 'too_long',
            message: `Must be at most ${field.maxLength} characters`,
          },
        ]
      }
      return []
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return invalid(field, 'Expected a number')
      }
      const issues: RecordValidationIssue[] = []
      if (field.min !== undefined && value < field.min) {
        issues.push({ fieldId: field.id, code: 'out_of_range', message: `Must be at least ${field.min}` })
      }
      if (field.max !== undefined && value > field.max) {
        issues.push({ fieldId: field.id, code: 'out_of_range', message: `Must be at most ${field.max}` })
      }
      if (
        field.step !== undefined &&
        (field.inputMethod === 'slider' || field.inputMethod === 'stepSelect')
      ) {
        const base = field.min ?? 0
        const steps = (value - base) / field.step
        if (Math.abs(steps - Math.round(steps)) > 1e-9) {
          issues.push({
            fieldId: field.id,
            code: 'out_of_range',
            message: `Must be in increments of ${field.step}`,
          })
        }
      }
      if (field.decimalPlaces !== undefined) {
        const factor = 10 ** field.decimalPlaces
        if (Math.abs(value * factor - Math.round(value * factor)) > 1e-9) {
          issues.push({
            fieldId: field.id,
            code: 'out_of_range',
            message: `Must have at most ${field.decimalPlaces} decimal places`,
          })
        }
      }
      return issues
    }
    case 'boolean':
      return typeof value === 'boolean' ? [] : invalid(field, 'Expected a boolean')
    case 'choice': {
      if (typeof value !== 'string') return invalid(field, 'Expected a choice id')
      const ids = new Set((field.options ?? []).map((option) => option.id))
      return ids.has(value)
        ? []
        : [{ fieldId: field.id, code: 'invalid_choice', message: 'Not a defined choice' }]
    }
    case 'datetime': {
      // Strict ISO 8601 with seconds and an explicit offset, matching
      // what the admin form sends (toISOString) and the seconds-level
      // management decided for this type. Loose forms Date.parse would
      // accept ("2026/01/01", date only, no offset) are rejected.
      if (
        typeof value !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(value) ||
        Number.isNaN(Date.parse(value))
      ) {
        return invalid(field, 'Expected an ISO datetime string with seconds and offset')
      }
      return []
    }
    case 'image': {
      if (
        !Array.isArray(value) ||
        value.some(
          (image) =>
            typeof image !== 'object' ||
            image === null ||
            !('key' in image) ||
            typeof image.key !== 'string' ||
            !IMAGE_KEY_PATTERN.test(image.key) ||
            !('alt' in image) ||
            typeof image.alt !== 'string' ||
            image.alt.length > 500,
        )
      ) {
        return invalid(field, 'Expected an array of image references')
      }
      const max = field.maxCount ?? DEFAULT_MAX_IMAGES
      if (value.length > max) {
        return [{ fieldId: field.id, code: 'out_of_range', message: `At most ${max} images` }]
      }
      return []
    }
    case 'location': {
      if (
        typeof value !== 'object' ||
        Array.isArray(value) ||
        !('latitude' in value) ||
        !('longitude' in value) ||
        typeof value.latitude !== 'number' ||
        typeof value.longitude !== 'number' ||
        !Number.isFinite(value.latitude) ||
        !Number.isFinite(value.longitude) ||
        value.latitude < -90 ||
        value.latitude > 90 ||
        value.longitude < -180 ||
        value.longitude > 180
      ) {
        return invalid(
          field,
          'Expected { latitude: -90..90, longitude: -180..180 }',
        )
      }
      return []
    }
    case 'tags': {
      if (!Array.isArray(value) || value.some((tag) => typeof tag !== 'string' || tag.trim() === '')) {
        return invalid(field, 'Expected an array of non-empty tag strings')
      }
      if (value.length > MAX_TAGS_PER_FIELD) {
        return [
          {
            fieldId: field.id,
            code: 'out_of_range',
            message: `At most ${MAX_TAGS_PER_FIELD} tags`,
          },
        ]
      }
      const trimmed = (value as string[]).map((tag) => tag.trim())
      if (trimmed.some((tag) => tag.length > MAX_TAG_LENGTH)) {
        return [
          {
            fieldId: field.id,
            code: 'too_long',
            message: `Each tag must be at most ${MAX_TAG_LENGTH} characters`,
          },
        ]
      }
      // Duplicates are removed on save (see records service), not rejected.
      return []
    }
  }
}
