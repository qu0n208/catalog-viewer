import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import {
  definitionDocumentSchema,
  emptyField,
  fieldTypeSchema,
  newOptionId,
  type DefinitionDocument,
  type FieldDefinition,
  type FieldType,
  type RecordTypeDefinition,
} from './schema'

type DefinitionFormProps = {
  initial: DefinitionDocument
  onSave: (document: DefinitionDocument) => Promise<void>
  saving?: boolean
}

const fieldTypes = fieldTypeSchema.options

function numberOrUndefined(value: string): number | undefined {
  if (value.trim() === '') return undefined
  const parsed = Number(value)
  return Number.isNaN(parsed) ? undefined : parsed
}

function FieldEditor({
  field,
  index,
  total,
  onChange,
  onRemove,
  onMove,
}: {
  field: FieldDefinition
  index: number
  total: number
  onChange: (field: FieldDefinition) => void
  onRemove: () => void
  onMove: (direction: -1 | 1) => void
}) {
  const { t } = useTranslation()
  const prefix = `field-${field.id}`
  const update = (patch: Partial<FieldDefinition>) => onChange({ ...field, ...patch })

  return (
    <fieldset className="flex flex-col gap-3 rounded-md border p-4">
      <legend className="px-1 text-sm font-medium">
        {t('definition.field')} {index + 1}
        <span className="ml-2 font-mono text-xs text-muted-foreground">{field.id}</span>
      </legend>
      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <Label htmlFor={`${prefix}-label`}>{t('definition.fieldLabel')}</Label>
          <Input
            id={`${prefix}-label`}
            value={field.label}
            onChange={(e) => update({ label: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}-type`}>{t('definition.fieldType')}</Label>
          <select
            id={`${prefix}-type`}
            className="h-9 rounded-md border bg-transparent px-2 text-sm"
            value={field.type}
            onChange={(e) => {
              const type = e.target.value as FieldType
              update({
                type,
                options:
                  type === 'choice'
                    ? (field.options ?? [{ id: newOptionId(), label: '' }])
                    : field.options,
              })
            }}
          >
            {fieldTypes.map((type) => (
              <option key={type} value={type}>
                {t(`definition.type.${type}`)}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 pt-6 text-sm">
          <input
            type="checkbox"
            checked={field.required}
            onChange={(e) => update({ required: e.target.checked })}
          />
          {t('definition.required')}
        </label>
        <label className="flex items-center gap-2 pt-6 text-sm">
          <input
            type="checkbox"
            checked={field.visibleToViewer}
            onChange={(e) => update({ visibleToViewer: e.target.checked })}
          />
          {t('definition.visibleToViewer')}
        </label>
      </div>

      {field.type === 'string' && (
        <div className="flex max-w-48 flex-col gap-1">
          <Label htmlFor={`${prefix}-maxLength`}>{t('definition.maxLength')}</Label>
          <Input
            id={`${prefix}-maxLength`}
            type="number"
            min={1}
            value={field.maxLength ?? ''}
            onChange={(e) => update({ maxLength: numberOrUndefined(e.target.value) })}
          />
        </div>
      )}
      {field.type === 'number' && (
        <div className="flex flex-wrap gap-3">
          {(
            [
              ['min', t('definition.min')],
              ['max', t('definition.max')],
              ['decimalPlaces', t('definition.decimalPlaces')],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="flex w-32 flex-col gap-1">
              <Label htmlFor={`${prefix}-${key}`}>{label}</Label>
              <Input
                id={`${prefix}-${key}`}
                type="number"
                value={field[key] ?? ''}
                onChange={(e) => update({ [key]: numberOrUndefined(e.target.value) })}
              />
            </div>
          ))}
          <div className="flex w-32 flex-col gap-1">
            <Label htmlFor={`${prefix}-unit`}>{t('definition.unit')}</Label>
            <Input
              id={`${prefix}-unit`}
              value={field.unit ?? ''}
              onChange={(e) => update({ unit: e.target.value || undefined })}
            />
          </div>
        </div>
      )}
      {field.type === 'choice' && (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium">{t('definition.options')}</span>
          {(field.options ?? []).map((option, optionIndex) => (
            <div key={option.id} className="flex items-center gap-2">
              <Input
                aria-label={`${t('definition.option')} ${optionIndex + 1}`}
                value={option.label}
                onChange={(e) =>
                  update({
                    options: (field.options ?? []).map((candidate) =>
                      candidate.id === option.id
                        ? { ...candidate, label: e.target.value }
                        : candidate,
                    ),
                  })
                }
              />
              <span className="font-mono text-xs text-muted-foreground">{option.id}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  update({
                    options: (field.options ?? []).filter(
                      (candidate) => candidate.id !== option.id,
                    ),
                  })
                }
              >
                {t('definition.remove')}
              </Button>
            </div>
          ))}
          <div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                update({
                  options: [...(field.options ?? []), { id: newOptionId(), label: '' }],
                })
              }
            >
              {t('definition.addOption')}
            </Button>
          </div>
        </div>
      )}
      {field.type === 'datetime' && (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}-displayFormat`}>
            {t('definition.displayFormat')}
          </Label>
          <select
            id={`${prefix}-displayFormat`}
            className="h-9 w-48 rounded-md border bg-transparent px-2 text-sm"
            value={field.displayFormat ?? 'datetime'}
            onChange={(e) =>
              update({ displayFormat: e.target.value as 'datetime' | 'date' })
            }
          >
            <option value="datetime">{t('definition.displayDatetime')}</option>
            <option value="date">{t('definition.displayDate')}</option>
          </select>
        </div>
      )}

      <div className="flex gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          {t('definition.moveUp')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={index === total - 1}
          onClick={() => onMove(1)}
        >
          {t('definition.moveDown')}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
          {t('definition.removeField')}
        </Button>
      </div>
    </fieldset>
  )
}

function RecordTypeEditor({
  title,
  recordType,
  onChange,
}: {
  title: string
  recordType: RecordTypeDefinition
  onChange: (recordType: RecordTypeDefinition) => void
}) {
  const { t } = useTranslation()
  const updateField = (index: number, field: FieldDefinition) =>
    onChange({
      ...recordType,
      fields: recordType.fields.map((candidate, i) => (i === index ? field : candidate)),
    })
  const moveField = (index: number, direction: -1 | 1) => {
    const fields = [...recordType.fields]
    const target = index + direction
    if (target < 0 || target >= fields.length) return
    const [moved] = fields.splice(index, 1)
    fields.splice(target, 0, moved!)
    onChange({ ...recordType, fields })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex max-w-md flex-col gap-1">
          <Label htmlFor={`record-type-${title}`}>{t('definition.recordTypeLabel')}</Label>
          <Input
            id={`record-type-${title}`}
            value={recordType.label}
            onChange={(e) => onChange({ ...recordType, label: e.target.value })}
          />
        </div>
        {recordType.fields.map((field, index) => (
          <FieldEditor
            key={field.id}
            field={field}
            index={index}
            total={recordType.fields.length}
            onChange={(next) => updateField(index, next)}
            onRemove={() =>
              onChange({
                ...recordType,
                fields: recordType.fields.filter((_, i) => i !== index),
              })
            }
            onMove={(direction) => moveField(index, direction)}
          />
        ))}
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              onChange({ ...recordType, fields: [...recordType.fields, emptyField()] })
            }
          >
            {t('definition.addField')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export function DefinitionForm({ initial, onSave, saving = false }: DefinitionFormProps) {
  const { t } = useTranslation()
  const [document, setDocument] = useState<DefinitionDocument>(initial)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const parsed = definitionDocumentSchema.safeParse(document)
    if (!parsed.success) {
      const parentIssue = parsed.error.issues.find(
        (issue) => issue.path.join('.') === 'recordTypes.parent.label',
      )
      setError(
        parentIssue ? t('definition.parentLabelRequired') : t('definition.invalid'),
      )
      return
    }
    setError(null)
    await onSave(parsed.data)
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('definition.site')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex max-w-md flex-col gap-1">
            <Label htmlFor="site-name">{t('definition.siteName')}</Label>
            <Input
              id="site-name"
              value={document.site.name}
              onChange={(e) =>
                setDocument({ ...document, site: { ...document.site, name: e.target.value } })
              }
            />
          </div>
          <div className="flex max-w-md flex-col gap-1">
            <Label htmlFor="site-description">{t('definition.siteDescription')}</Label>
            <Input
              id="site-description"
              value={document.site.description}
              onChange={(e) =>
                setDocument({
                  ...document,
                  site: { ...document.site, description: e.target.value },
                })
              }
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={document.site.searchInflow}
              onChange={(e) =>
                setDocument({
                  ...document,
                  site: { ...document.site, searchInflow: e.target.checked },
                })
              }
            />
            {t('definition.searchInflow')}
          </label>
          <div className="flex flex-col gap-1">
            <Label htmlFor="editor-scope">{t('definition.editorScope')}</Label>
            <select
              id="editor-scope"
              className="h-9 w-64 rounded-md border bg-transparent px-2 text-sm"
              value={document.permissions.editorScope}
              onChange={(e) =>
                setDocument({
                  ...document,
                  permissions: {
                    ...document.permissions,
                    editorScope: e.target.value as 'all' | 'own',
                  },
                })
              }
            >
              <option value="all">{t('definition.editorScopeAll')}</option>
              <option value="own">{t('definition.editorScopeOwn')}</option>
            </select>
          </div>
        </CardContent>
      </Card>

      <RecordTypeEditor
        title={t('definition.parentType')}
        recordType={document.recordTypes.parent}
        onChange={(parent) =>
          setDocument({ ...document, recordTypes: { ...document.recordTypes, parent } })
        }
      />

      {document.recordTypes.child ? (
        <>
          <RecordTypeEditor
            title={t('definition.childType')}
            recordType={document.recordTypes.child}
            onChange={(child) =>
              setDocument({ ...document, recordTypes: { ...document.recordTypes, child } })
            }
          />
          <div>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                const { child: _child, ...rest } = document.recordTypes
                setDocument({ ...document, recordTypes: rest })
              }}
            >
              {t('definition.removeChildType')}
            </Button>
          </div>
        </>
      ) : (
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setDocument({
                ...document,
                recordTypes: {
                  ...document.recordTypes,
                  child: { label: t('definition.childTypeDefault'), fields: [] },
                },
              })
            }
          >
            {t('definition.addChildType')}
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={saving}>
          {saving ? t('definition.saving') : t('definition.save')}
        </Button>
      </div>
    </form>
  )
}
