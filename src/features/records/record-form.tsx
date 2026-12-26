import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { FieldDefinition } from '@/features/definition/schema'

import type { RecordValue, RecordValues } from './schema'

interface RecordFormProps {
  fields: FieldDefinition[]
  initial: RecordValues
  saving: boolean
  onSave: (values: RecordValues) => Promise<void>
}

/** Form text state per field; converted to typed values on save. */
type FormState = Record<string, string>

function toFormState(fields: FieldDefinition[], values: RecordValues): FormState {
  const state: FormState = {}
  for (const field of fields) {
    const value = values[field.id]
    if (value === null || value === undefined) {
      state[field.id] = ''
    } else if (Array.isArray(value)) {
      state[field.id] = value.join(', ')
    } else if (field.type === 'datetime' && typeof value === 'string') {
      state[field.id] = value.slice(0, 16)
    } else {
      state[field.id] = String(value)
    }
  }
  return state
}

function toValues(fields: FieldDefinition[], state: FormState): RecordValues {
  const values: RecordValues = {}
  for (const field of fields) {
    const raw = (state[field.id] ?? '').trim()
    if (raw === '') {
      values[field.id] = null
      continue
    }
    switch (field.type) {
      case 'number': {
        const parsed = Number(raw)
        values[field.id] = Number.isFinite(parsed) ? parsed : raw
        break
      }
      case 'boolean':
        values[field.id] = raw === 'true'
        break
      case 'tags':
        values[field.id] = raw
          .split(',')
          .map((tag) => tag.trim())
          .filter((tag) => tag !== '')
        break
      case 'datetime':
        values[field.id] = new Date(raw).toISOString()
        break
      default:
        values[field.id] = raw
    }
  }
  return values
}

/**
 * Dynamic form generated from the parent field definitions. Drafts
 * may be incomplete: required checks run at publish time, while the
 * API enforces type and range on every save.
 */
export function RecordForm({ fields, initial, saving, onSave }: RecordFormProps) {
  const { t } = useTranslation()
  const sorted = [...fields].sort((a, b) => a.order - b.order)
  const [state, setState] = useState<FormState>(() => toFormState(sorted, initial))

  const set = (id: string, value: string) =>
    setState((current) => ({ ...current, [id]: value }))

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void onSave(toValues(sorted, state))
      }}
    >
      {sorted.map((field) => {
        const inputId = `record-field-${field.id}`
        const value = state[field.id] ?? ''
        return (
          <div key={field.id} className="flex flex-col gap-1">
            <Label htmlFor={inputId}>
              {field.label}
              {field.required ? ` (${t('records.required')})` : ''}
              {field.unit ? ` [${field.unit}]` : ''}
            </Label>
            {field.type === 'string' && (field.maxLength === undefined || field.maxLength > 200) ? (
              <textarea
                id={inputId}
                className="min-h-24 rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                value={value}
                maxLength={field.maxLength}
                onChange={(event) => set(field.id, event.target.value)}
              />
            ) : field.type === 'choice' ? (
              <select
                id={inputId}
                className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                value={value}
                onChange={(event) => set(field.id, event.target.value)}
              >
                <option value="" />
                {(field.options ?? []).map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : field.type === 'boolean' ? (
              <select
                id={inputId}
                className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                value={value}
                onChange={(event) => set(field.id, event.target.value)}
              >
                <option value="" />
                <option value="true">{t('records.yes')}</option>
                <option value="false">{t('records.no')}</option>
              </select>
            ) : (
              <Input
                id={inputId}
                type={
                  field.type === 'number'
                    ? 'number'
                    : field.type === 'datetime'
                      ? field.displayFormat === 'date'
                        ? 'date'
                        : 'datetime-local'
                      : 'text'
                }
                value={value}
                min={field.type === 'number' ? field.min : undefined}
                max={field.type === 'number' ? field.max : undefined}
                step={
                  field.type === 'number'
                    ? field.decimalPlaces !== undefined
                      ? 10 ** -field.decimalPlaces
                      : 'any'
                    : undefined
                }
                maxLength={field.type === 'string' ? field.maxLength : undefined}
                placeholder={field.type === 'tags' ? t('records.tagsPlaceholder') : undefined}
                onChange={(event) => set(field.id, event.target.value)}
              />
            )}
          </div>
        )
      })}
      <div>
        <Button type="submit" disabled={saving}>
          {saving ? t('records.saving') : t('records.saveDraft')}
        </Button>
      </div>
    </form>
  )
}

export type { RecordValue }
