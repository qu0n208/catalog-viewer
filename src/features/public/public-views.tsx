import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { FieldDefinition } from '@/features/definition/schema'
import { isImageKey } from '@/features/records/schema'
import { localizedPath, type Locale } from '@/i18n/locale'

import { displayFields, formatValue, headingValue } from './format'
import type { PublicDetail, PublicList, PublicRecord } from './schema'

function FieldRows({
  fields,
  record,
  locale,
}: {
  fields: FieldDefinition[]
  record: PublicRecord
  locale: Locale
}) {
  const { t } = useTranslation()
  const rows = fields
    .map((field) => ({
      field,
      text: formatValue(field, record.values[field.id], locale, {
        yes: t('records.yes'),
        no: t('records.no'),
      }),
      images:
        field.type === 'image' && Array.isArray(record.values[field.id])
          ? (record.values[field.id] as { key: string; alt: string }[]).filter((image) =>
              isImageKey(image.key),
            )
          : [],
    }))
    .filter((row) => row.text !== '' || row.images.length > 0)
  if (rows.length === 0) return null
  return (
    <dl className="flex flex-col gap-2">
      {rows.map(({ field, text, images }) => (
        <div key={field.id} className="flex gap-3 text-sm">
          <dt className="shrink-0 text-muted-foreground">{field.label}</dt>
          <dd className="whitespace-pre-wrap">
            {images.length > 0 ? (
              <span className="flex flex-wrap gap-2">
                {images.map((image) => (
                  <img
                    key={image.key}
                    src={`/api/images/${encodeURIComponent(image.key)}`}
                    alt={image.alt}
                    loading="lazy"
                    className="max-h-48 rounded object-cover"
                  />
                ))}
              </span>
            ) : (
              text
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function PublicListView({ data, locale }: { data: PublicList; locale: Locale }) {
  const { t } = useTranslation()
  const fields = displayFields(data.fields, data.display.list.fields)
  const title = data.site.name || data.parentLabel
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {data.site.description && (
          <p className="text-muted-foreground">{data.site.description}</p>
        )}
      </div>
      {data.records.length === 0 ? (
        <p className="text-muted-foreground">{t('viewer.empty')}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {data.records.map((record) => (
            <li key={record.id}>
              <Card>
                <CardHeader>
                  <CardTitle>
                    <Link
                      className="underline-offset-4 hover:underline"
                      to={localizedPath(`/records/${record.id}`, locale)}
                    >
                      {headingValue(data.fields, record)}
                    </Link>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <FieldRows fields={fields} record={record} locale={locale} />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function PublicDetailView({ data, locale }: { data: PublicDetail; locale: Locale }) {
  const { t } = useTranslation()
  const isChild = data.record.recordType === 'child'
  const fields = isChild
    ? data.fields
    : displayFields(data.fields, data.display.detail.fields)
  return (
    <div className="flex flex-col gap-6">
      <Link
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        to={localizedPath('/', locale)}
      >
        {t('viewer.backToList')}
      </Link>
      <h1 className="text-2xl font-semibold">{headingValue(data.fields, data.record)}</h1>
      <FieldRows fields={fields} record={data.record} locale={locale} />
      {data.parent && (
        <p className="text-sm">
          <span className="text-muted-foreground">{data.parentLabel}: </span>
          <Link
            className="underline-offset-4 hover:underline"
            to={localizedPath(`/records/${data.parent.id}`, locale)}
          >
            {headingValue(data.parentFields, data.parent)}
          </Link>
        </p>
      )}
      {data.children.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{data.childLabel}</h2>
          <ul className="flex flex-col divide-y">
            {data.children.map((child) => (
              <li key={child.id} className="flex flex-col gap-1 py-3">
                <Link
                  className="font-medium underline-offset-4 hover:underline"
                  to={localizedPath(`/records/${child.id}`, locale)}
                >
                  {headingValue(data.childFields, child)}
                </Link>
                <FieldRows fields={data.childFields} record={child} locale={locale} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
