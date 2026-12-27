import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { FieldDefinition } from '@/features/definition/schema'

import { uploadImage } from './api'
import { isImageKey, isLocationValue, type RecordValue, type RecordValues, type TagSuggestions } from './schema'

interface ImageReference { key: string; alt: string }

interface RecordFormProps {
  fields: FieldDefinition[]
  initial: RecordValues
  saving: boolean
  onSave: (values: RecordValues) => Promise<void>
  tagSuggestions?: TagSuggestions
}

/** Form text state per field; converted to typed values on save. */
type FormState = Record<string, string>

function toFormState(fields: FieldDefinition[], values: RecordValues): FormState {
  const state: FormState = {}
  for (const field of fields) {
    const value = values[field.id]
    if (field.type === 'location') {
      state[`${field.id}:latitude`] = isLocationValue(value) ? String(value.latitude) : ''
      state[`${field.id}:longitude`] = isLocationValue(value)
        ? String(value.longitude)
        : ''
      state[field.id] = ''
    } else if (value === null || value === undefined) {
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

function toValues(
  fields: FieldDefinition[],
  state: FormState,
  images: Record<string, ImageReference[]>,
): RecordValues {
  const values: RecordValues = {}
  for (const field of fields) {
    if (field.type === 'image') {
      const refs = images[field.id] ?? []
      values[field.id] = refs.length > 0 ? refs : null
      continue
    }
    if (field.type === 'location') {
      const latitudeRaw = (state[`${field.id}:latitude`] ?? '').trim()
      const longitudeRaw = (state[`${field.id}:longitude`] ?? '').trim()
      if (latitudeRaw === '' && longitudeRaw === '') {
        values[field.id] = null
      } else {
        const latitude = Number(latitudeRaw)
        const longitude = Number(longitudeRaw)
        // Out-of-range or incomplete input is sent as-is in shape so the
        // API validation reports it instead of silently dropping it.
        values[field.id] = {
          latitude: Number.isFinite(latitude) ? latitude : Number.NaN,
          longitude: Number.isFinite(longitude) ? longitude : Number.NaN,
        }
      }
      continue
    }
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
        values[field.id] = [
          ...new Set(
            raw
              .split(',')
              .map((tag) => tag.trim())
              .filter((tag) => tag !== ''),
          ),
        ]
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

function stepOptions(field: FieldDefinition): number[] {
  const min = field.min ?? 0
  const max = field.max ?? min
  const step = field.step ?? (field.decimalPlaces !== undefined ? 10 ** -field.decimalPlaces : 1)
  const count = Math.min(1001, Math.floor((max - min) / step + 1e-9) + 1)
  return Array.from({ length: count }, (_, i) => Number((min + i * step).toFixed(10)))
}

/**
 * Dynamic form generated from the parent field definitions. Drafts
 * may be incomplete: required checks run at publish time, while the
 * API enforces type and range on every save.
 */
export function RecordForm({ fields, initial, saving, onSave, tagSuggestions }: RecordFormProps) {
  const { t } = useTranslation()
  const sorted = [...fields].sort((a, b) => a.order - b.order)
  const [state, setState] = useState<FormState>(() => toFormState(sorted, initial))
  const [images, setImages] = useState<Record<string, ImageReference[]>>(() => {
    const result: Record<string, ImageReference[]> = {}
    for (const field of sorted) {
      if (field.type !== 'image') continue
      const value = initial[field.id]
      result[field.id] = Array.isArray(value)
        ? (value as ImageReference[]).filter(
            (image) => typeof image === 'object' && image !== null && 'key' in image,
          )
        : []
    }
    return result
  })
  const [uploadError, setUploadError] = useState(false)

  const set = (id: string, value: string) =>
    setState((current) => ({ ...current, [id]: value }))

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        void onSave(toValues(sorted, state, images))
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
            {field.type === 'location' ? (
              <div className="flex flex-wrap gap-3">
                {(['latitude', 'longitude'] as const).map((axis) => (
                  <div key={axis} className="flex w-40 flex-col gap-1">
                    <Label htmlFor={`${inputId}-${axis}`}>{t(`records.${axis}`)}</Label>
                    <Input
                      id={`${inputId}-${axis}`}
                      type="number"
                      step="any"
                      min={axis === 'latitude' ? -90 : -180}
                      max={axis === 'latitude' ? 90 : 180}
                      value={state[`${field.id}:${axis}`] ?? ''}
                      onChange={(event) => set(`${field.id}:${axis}`, event.target.value)}
                    />
                  </div>
                ))}
              </div>
            ) : field.type === 'image' ? (
              <div className="flex flex-col gap-2">
                {(images[field.id] ?? []).map((image, index) => (
                  <div key={image.key} className="flex items-center gap-2">
                    <img
                      src={isImageKey(image.key) ? `/api/images/${encodeURIComponent(image.key)}` : undefined}
                      alt={image.alt}
                      className="h-16 w-16 rounded object-cover"
                    />
                    <Input
                      aria-label={t('records.imageAlt')}
                      placeholder={t('records.imageAlt')}
                      value={image.alt}
                      onChange={(event) =>
                        setImages((current) => ({
                          ...current,
                          [field.id]: (current[field.id] ?? []).map((candidate, i) =>
                            i === index ? { ...candidate, alt: event.target.value } : candidate,
                          ),
                        }))
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setImages((current) => ({
                          ...current,
                          [field.id]: (current[field.id] ?? []).filter((_, i) => i !== index),
                        }))
                      }
                    >
                      {t('records.imageRemove')}
                    </Button>
                  </div>
                ))}
                <Input
                  id={inputId}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])]
                    event.target.value = ''
                    void (async () => {
                      try {
                        const uploaded: ImageReference[] = []
                        for (const file of files) {
                          const { key } = await uploadImage(file)
                          uploaded.push({ key, alt: '' })
                        }
                        setUploadError(false)
                        setImages((current) => ({
                          ...current,
                          [field.id]: [...(current[field.id] ?? []), ...uploaded].slice(
                            0,
                            field.maxCount ?? 10,
                          ),
                        }))
                      } catch {
                        setUploadError(true)
                      }
                    })()
                  }}
                />
                {uploadError && (
                  <p className="text-sm text-destructive">{t('records.imageUploadFailed')}</p>
                )}
              </div>
            ) : field.type === 'number' && field.inputMethod === 'slider' ? (
              <div className="flex items-center gap-3">
                <input
                  id={inputId}
                  type="range"
                  className="flex-1"
                  min={field.min ?? 0}
                  max={field.max ?? 100}
                  step={field.step ?? (field.decimalPlaces !== undefined ? 10 ** -field.decimalPlaces : 1)}
                  value={value === '' ? (field.min ?? 0) : value}
                  onChange={(event) => set(field.id, event.target.value)}
                />
                <output>{value}</output>
                {value !== '' && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => set(field.id, '')}>
                    ×
                  </Button>
                )}
              </div>
            ) : field.type === 'number' && field.inputMethod === 'stepSelect' ? (
              <select
                id={inputId}
                className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                value={value}
                onChange={(event) => set(field.id, event.target.value)}
              >
                <option value="" />
                {stepOptions(field).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : field.type === 'string' && (field.maxLength === undefined || field.maxLength > 200) ? (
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
            ) : field.type === 'tags' ? (
              <div className="flex flex-col gap-2">
                <Input
                  id={inputId}
                  type="text"
                  value={value}
                  placeholder={t('records.tagsPlaceholder')}
                  onChange={(event) => set(field.id, event.target.value)}
                />
                {(tagSuggestions?.[field.id] ?? []).length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-sm text-muted-foreground">{t('records.existingTags')}</span>
                    {(tagSuggestions?.[field.id] ?? []).map((candidate) => {
                      const selected = value.split(',').map((tag) => tag.trim()).includes(candidate.value)
                      return (
                        <Button
                          key={candidate.value}
                          type="button"
                          variant={selected ? 'secondary' : 'outline'}
                          size="sm"
                          aria-pressed={selected}
                          onClick={() => {
                            const current = value.split(',').map((tag) => tag.trim()).filter(Boolean)
                            set(field.id, (selected ? current.filter((tag) => tag !== candidate.value) : [...current, candidate.value]).join(', '))
                          }}
                        >
                          {candidate.value} ({candidate.count})
                        </Button>
                      )
                    })}
                  </div>
                )}
              </div>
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
