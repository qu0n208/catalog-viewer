import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { BarChart } from '@/components/bar-chart'
import { RecordChart } from '@/components/record-chart'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { FieldDefinition } from '@/features/definition/schema'
import { isImageKey, isLocationValue } from '@/features/records/schema'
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

function recordLink(record: PublicRecord, fields: FieldDefinition[], locale: Locale) {
  return (
    <Link
      className="underline-offset-4 hover:underline"
      to={localizedPath(`/records/${encodeURIComponent(record.id)}`, locale)}
    >
      {headingValue(fields, record)}
    </Link>
  )
}

function CardList({
  data,
  fields,
  locale,
  withMiniGraph,
}: {
  data: PublicList
  fields: FieldDefinition[]
  locale: Locale
  withMiniGraph: boolean
}) {
  const numericFields = data.fields.filter((field) => field.type === 'number')
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {data.records.map((record) => {
        const chartData = numericFields.flatMap((field) => {
          const value = record.values[field.id]
          return typeof value === 'number' ? [{ label: field.label, value }] : []
        })
        return (
          <li key={record.id}>
            <Card>
              <CardHeader>
                <CardTitle>{recordLink(record, data.fields, locale)}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <FieldRows fields={fields} record={record} locale={locale} />
                {withMiniGraph && chartData.length > 0 && (
                  <BarChart title={headingValue(data.fields, record)} data={chartData} />
                )}
              </CardContent>
            </Card>
          </li>
        )
      })}
    </ul>
  )
}

function TableList({
  data,
  fields,
  locale,
}: {
  data: PublicList
  fields: FieldDefinition[]
  locale: Locale
}) {
  const { t } = useTranslation()
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{data.parentLabel}</TableHead>
          {fields.map((field) => (
            <TableHead key={field.id} scope="col">
              {field.label}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.records.map((record) => (
          <TableRow key={record.id}>
            <TableCell>{recordLink(record, data.fields, locale)}</TableCell>
            {fields.map((field) => (
              <TableCell key={field.id}>
                {formatValue(field, record.values[field.id], locale, {
                  yes: t('records.yes'),
                  no: t('records.no'),
                })}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/**
 * Dependency-free representative-point map: points are plotted by
 * latitude/longitude on an SVG plane (no external tiles, so the CSP
 * stays self-only), each point links to the detail page, and the
 * same points are listed as text for accessibility. A tile map can
 * replace this later without changing the definition format.
 */
function MapList({ data, locale }: { data: PublicList; locale: Locale }) {
  const { t } = useTranslation()
  const locationField = data.fields.find((field) => field.type === 'location')
  const points = locationField
    ? data.records.flatMap((record) => {
        const value = record.values[locationField.id]
        return isLocationValue(value) ? [{ record, value }] : []
      })
    : []
  if (!locationField || points.length === 0) {
    return <p className="text-muted-foreground">{t('viewer.mapEmpty')}</p>
  }
  const latitudes = points.map((point) => point.value.latitude)
  const longitudes = points.map((point) => point.value.longitude)
  const minLat = Math.min(...latitudes)
  const maxLat = Math.max(...latitudes)
  const minLng = Math.min(...longitudes)
  const maxLng = Math.max(...longitudes)
  const width = 640
  const height = 400
  const pad = 40
  const project = (latitude: number, longitude: number) => ({
    x:
      maxLng === minLng
        ? width / 2
        : pad + ((longitude - minLng) / (maxLng - minLng)) * (width - pad * 2),
    y:
      maxLat === minLat
        ? height / 2
        : pad + ((maxLat - latitude) / (maxLat - minLat)) * (height - pad * 2),
  })
  return (
    <div className="flex flex-col gap-4">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={t('viewer.mapTitle')}
        className="w-full max-w-2xl rounded-md border bg-muted/30"
      >
        {points.map(({ record, value }) => {
          const { x, y } = project(value.latitude, value.longitude)
          const label = headingValue(data.fields, record)
          return (
            <a
              key={record.id}
              href={localizedPath(`/records/${encodeURIComponent(record.id)}`, locale)}
            >
              <title>{label}</title>
              <circle cx={x} cy={y} r={8} className="fill-primary" />
              <text x={x + 12} y={y + 4} className="fill-current text-sm">
                {label}
              </text>
            </a>
          )
        })}
      </svg>
      <ul className="flex flex-col gap-1 text-sm">
        {points.map(({ record, value }) => (
          <li key={record.id}>
            {recordLink(record, data.fields, locale)}
            <span className="text-muted-foreground">
              {' '}
              ({value.latitude}, {value.longitude})
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function NumericBarList({ data, locale }: { data: PublicList; locale: Locale }) {
  const { t } = useTranslation()
  const numericFields = data.fields.filter((field) => field.type === 'number')
  if (numericFields.length === 0) {
    return <p className="text-muted-foreground">{t('viewer.numericBarEmpty')}</p>
  }
  const scaleOf = (field: FieldDefinition) => {
    if (field.max !== undefined && field.max > 0) return field.max
    const values = data.records.flatMap((record) => {
      const value = record.values[field.id]
      return typeof value === 'number' ? [value] : []
    })
    return Math.max(1, ...values)
  }
  return (
    <ul className="flex flex-col gap-4">
      {data.records.map((record) => (
        <li key={record.id} className="flex flex-col gap-2">
          <span className="font-medium">{recordLink(record, data.fields, locale)}</span>
          {numericFields.map((field) => {
            const value = record.values[field.id]
            const numeric = typeof value === 'number' ? value : null
            const percent =
              numeric === null
                ? 0
                : Math.min(100, Math.max(0, (numeric / scaleOf(field)) * 100))
            return (
              <div key={field.id} className="flex items-center gap-3 text-sm">
                <span className="w-32 shrink-0 text-muted-foreground">{field.label}</span>
                <span
                  className="h-3 flex-1 rounded bg-muted"
                  role="img"
                  aria-label={`${field.label}: ${numeric ?? ''}${field.unit ?? ''}`}
                >
                  <span
                    className="block h-3 rounded bg-primary"
                    style={{ width: `${percent}%` }}
                  />
                </span>
                <span className="w-20 shrink-0">
                  {numeric === null
                    ? ''
                    : formatValue(field, numeric, locale, {
                        yes: t('records.yes'),
                        no: t('records.no'),
                      })}
                </span>
              </div>
            )
          })}
        </li>
      ))}
    </ul>
  )
}

function TreeList({
  data,
  fields,
  locale,
}: {
  data: PublicList
  fields: FieldDefinition[]
  locale: Locale
}) {
  const childrenOf = new Map<string, PublicRecord[]>()
  for (const child of data.children) {
    if (!child.parentId) continue
    const siblings = childrenOf.get(child.parentId) ?? []
    siblings.push(child)
    childrenOf.set(child.parentId, siblings)
  }
  return (
    <ul className="flex flex-col gap-3">
      {data.records.map((record) => (
        <li key={record.id} className="flex flex-col gap-1">
          <span className="font-medium">{recordLink(record, data.fields, locale)}</span>
          <FieldRows fields={fields} record={record} locale={locale} />
          {(childrenOf.get(record.id) ?? []).length > 0 && (
            <ul className="ml-6 flex flex-col gap-1 border-l pl-4">
              {(childrenOf.get(record.id) ?? []).map((child) => (
                <li key={child.id} className="flex flex-col gap-1">
                  {recordLink(child, data.childFields, locale)}
                  <FieldRows fields={data.childFields} record={child} locale={locale} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}

function ListControls({
  data,
  locale,
  search,
}: {
  data: PublicList
  locale: Locale
  search: URLSearchParams
}) {
  const { t } = useTranslation()
  const byId = new Map(data.fields.map((field) => [field.id, field]))
  const configured = (ids: string[], fallback: FieldDefinition[]) =>
    ids.length > 0
      ? ids.flatMap((id) => {
          const field = byId.get(id)
          return field ? [field] : []
        })
      : fallback
  const filterFields = configured(
    data.display.filterFields,
    data.fields.filter((field) => field.type !== 'image' && field.type !== 'location'),
  )
  const sortFields = configured(
    data.display.sortFields,
    data.fields.filter((field) => field.type !== 'image' && field.type !== 'location'),
  )
  const selectClass =
    'h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'
  return (
    <form
      method="get"
      action={localizedPath('/', locale)}
      className="flex flex-wrap items-end gap-3"
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor="viewer-q">{t('viewer.search')}</Label>
        <Input
          id="viewer-q"
          name="q"
          type="search"
          defaultValue={search.get('q') ?? ''}
          placeholder={t('viewer.searchPlaceholder')}
        />
      </div>
      {filterFields.map((field) => {
        const name = `f_${field.id}`
        const current = search.get(name) ?? ''
        return (
          <div key={field.id} className="flex flex-col gap-1">
            <Label htmlFor={`viewer-${name}`}>{field.label}</Label>
            {field.type === 'choice' ? (
              <select
                id={`viewer-${name}`}
                name={name}
                className={selectClass}
                defaultValue={current}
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
                id={`viewer-${name}`}
                name={name}
                className={selectClass}
                defaultValue={current}
              >
                <option value="" />
                <option value="true">{t('records.yes')}</option>
                <option value="false">{t('records.no')}</option>
              </select>
            ) : (
              <Input
                id={`viewer-${name}`}
                name={name}
                defaultValue={current}
                placeholder={
                  field.type === 'number' ? t('viewer.numberFilterPlaceholder') : undefined
                }
              />
            )}
          </div>
        )
      })}
      <div className="flex flex-col gap-1">
        <Label htmlFor="viewer-sort">{t('viewer.sort')}</Label>
        <select
          id="viewer-sort"
          name="sort"
          className={selectClass}
          defaultValue={search.get('sort') ?? ''}
        >
          <option value="">{t('viewer.sortDefault')}</option>
          {sortFields.map((field) => (
            <option key={field.id} value={field.id}>
              {field.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="viewer-order">{t('viewer.order')}</Label>
        <select
          id="viewer-order"
          name="order"
          className={selectClass}
          defaultValue={search.get('order') ?? 'desc'}
        >
          <option value="asc">{t('viewer.asc')}</option>
          <option value="desc">{t('viewer.desc')}</option>
        </select>
      </div>
      <Button type="submit">{t('viewer.apply')}</Button>
      <Link
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        to={localizedPath('/', locale)}
      >
        {t('viewer.reset')}
      </Link>
    </form>
  )
}

function Pagination({
  data,
  locale,
  search,
}: {
  data: PublicList
  locale: Locale
  search: URLSearchParams
}) {
  const { t } = useTranslation()
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize))
  if (totalPages <= 1) return null
  const pageHref = (page: number) => {
    const params = new URLSearchParams(search)
    params.set('page', String(page))
    return `${localizedPath('/', locale)}?${params.toString()}`
  }
  return (
    <nav aria-label={t('viewer.pagination')} className="flex items-center gap-4 text-sm">
      {data.page > 1 && (
        <Link className="underline-offset-4 hover:underline" to={pageHref(data.page - 1)}>
          {t('viewer.previousPage')}
        </Link>
      )}
      <span>
        {t('viewer.pageOf', { page: data.page, totalPages, total: data.total })}
      </span>
      {data.page < totalPages && (
        <Link className="underline-offset-4 hover:underline" to={pageHref(data.page + 1)}>
          {t('viewer.nextPage')}
        </Link>
      )}
    </nav>
  )
}

export function PublicListView({
  data,
  locale,
  search = new URLSearchParams(),
}: {
  data: PublicList
  locale: Locale
  search?: URLSearchParams
}) {
  const { t } = useTranslation()
  const fields = displayFields(data.fields, data.display.list.fields)
  const title = data.site.name || data.parentLabel
  const format = data.display.list.format
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {data.site.description && (
          <p className="text-muted-foreground">{data.site.description}</p>
        )}
      </div>
      <ListControls data={data} locale={locale} search={search} />
      {data.records.length === 0 ? (
        <p className="text-muted-foreground">{t('viewer.empty')}</p>
      ) : format === 'table' ? (
        <TableList data={data} fields={fields} locale={locale} />
      ) : format === 'map' ? (
        <MapList data={data} locale={locale} />
      ) : format === 'numericBar' ? (
        <NumericBarList data={data} locale={locale} />
      ) : format === 'tree' ? (
        <TreeList data={data} fields={fields} locale={locale} />
      ) : (
        <CardList
          data={data}
          fields={fields}
          locale={locale}
          withMiniGraph={format === 'miniGraph'}
        />
      )}
      <Pagination data={data} locale={locale} search={search} />
    </div>
  )
}

export function PublicDetailView({ data, locale }: { data: PublicDetail; locale: Locale }) {
  const { t } = useTranslation()
  const isChild = data.record.recordType === 'child'
  const fields = isChild
    ? data.fields
    : displayFields(data.fields, data.display.detail.fields)
  const graph = data.display.detail.graph ?? 'bar'
  const chartData = fields.flatMap((field) => {
    const value = data.record.values[field.id]
    return field.type === 'number' && typeof value === 'number'
      ? [{ label: field.label, value, max: field.max, unit: field.unit }]
      : []
  })
  const childNumericFields = data.childFields.filter((field) => field.type === 'number')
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
      {graph !== 'none' && chartData.length > 0 && (
        <RecordChart title={t('viewer.numericChart')} kind={graph} data={chartData} />
      )}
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
          {childNumericFields.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="font-medium">{t('viewer.childComparison')}</h3>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">{data.childLabel}</TableHead>
                    {childNumericFields.map((field) => (
                      <TableHead key={field.id} scope="col">
                        {field.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.children.map((child) => (
                    <TableRow key={child.id}>
                      <TableCell>{recordLink(child, data.childFields, locale)}</TableCell>
                      {childNumericFields.map((field) => (
                        <TableCell key={field.id}>
                          {formatValue(field, child.values[field.id], locale, {
                            yes: t('records.yes'),
                            no: t('records.no'),
                          })}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
