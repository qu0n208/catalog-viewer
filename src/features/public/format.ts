import type { FieldDefinition } from '@/features/definition/schema'
import type { RecordValue } from '@/features/records/schema'
import type { Locale } from '@/i18n/locale'

import type { PublicRecord } from './schema'

/** Fields to show: display definition if set, else every viewer-visible field. */
export function displayFields(
  fields: FieldDefinition[],
  configuredIds: string[],
): FieldDefinition[] {
  if (configuredIds.length === 0) return fields
  const byId = new Map(fields.map((field) => [field.id, field]))
  return configuredIds.flatMap((id) => {
    const field = byId.get(id)
    return field ? [field] : []
  })
}

/** Card/detail heading: the first string field's value, as in the admin list. */
export function headingValue(fields: FieldDefinition[], record: PublicRecord): string {
  for (const field of fields) {
    if (field.type !== 'string') continue
    const value = record.values[field.id]
    if (typeof value === 'string' && value !== '') return value
  }
  return record.id
}

export function formatValue(
  field: FieldDefinition,
  value: RecordValue | undefined,
  locale: Locale,
  yesNo: { yes: string; no: string },
): string {
  if (value === null || value === undefined) return ''
  switch (field.type) {
    case 'number':
      return typeof value === 'number'
        ? `${new Intl.NumberFormat(locale, {
            minimumFractionDigits: field.decimalPlaces ?? 0,
            maximumFractionDigits: field.decimalPlaces ?? 10,
          }).format(value)}${field.unit ?? ''}`
        : ''
    case 'boolean':
      return value ? yesNo.yes : yesNo.no
    case 'choice': {
      const option = field.options?.find((candidate) => candidate.id === value)
      return option?.label ?? ''
    }
    case 'datetime': {
      if (typeof value !== 'string') return ''
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return value
      return field.displayFormat === 'date'
        ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date)
        : new Intl.DateTimeFormat(locale, {
            dateStyle: 'medium',
            timeStyle: 'medium',
          }).format(date)
    }
    case 'location':
      return typeof value === 'object' && !Array.isArray(value)
        ? `${value.latitude}, ${value.longitude}`
        : ''
    case 'tags':
      return Array.isArray(value) ? value.join(', ') : ''
    default:
      return typeof value === 'string' ? value : ''
  }
}

