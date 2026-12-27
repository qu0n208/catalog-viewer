import type {
  RecordType,
  RecordValue,
  RecordValues,
  StoredRecord,
} from '../db/records.js'
import { getDefinition } from './definition.js'
import type { DefinitionDocument, FieldDefinition } from './definition-schema.js'
import type { RecordDependencies } from './records.js'

/** Upper bound for the viewer list until full paging is implemented. */
export const PUBLIC_LIST_LIMIT = 100

export interface PublicRecord {
  id: string
  recordType: RecordType
  parentId: string | null
  values: RecordValues
  updatedAt: string
}

export interface PublicSite {
  site: DefinitionDocument['site']
  parentLabel: string
  childLabel: string | null
  fields: FieldDefinition[]
  parentFields: FieldDefinition[]
  childFields: FieldDefinition[]
  display: DefinitionDocument['display']
}

export interface PublicRecordList extends PublicSite {
  records: PublicRecord[]
  /** Published children of the parents on this page (tree view). */
  children: PublicRecord[]
  total: number
  page: number
  pageSize: number
}

export interface PublicListQuery {
  /** Keyword search over the configured search fields. */
  q?: string
  /** Field filters, combined with AND. Numeric values accept `min..max`. */
  filters?: { fieldId: string; value: string }[]
  sort?: string
  order?: 'asc' | 'desc'
  page?: number
  pageSize?: number
}

export const DEFAULT_PAGE_SIZE = 20
export const MAX_PAGE_SIZE = 100

export interface PublicRecordDetail extends PublicSite {
  record: PublicRecord
  children: PublicRecord[]
  parent: PublicRecord | null
}

function visibleFields(
  type: DefinitionDocument['recordTypes']['parent'] | undefined,
): FieldDefinition[] {
  if (!type) return []
  return type.fields
    .filter((field) => field.visibleToViewer)
    .sort((a, b) => a.order - b.order)
}

function publicSite(document: DefinitionDocument): PublicSite {
  const fields = visibleFields(document.recordTypes.parent)
  const visibleIds = new Set(fields.map((field) => field.id))
  const onlyVisible = (ids: string[]) => ids.filter((id) => visibleIds.has(id))
  return {
    site: document.site,
    parentLabel: document.recordTypes.parent.label,
    childLabel: document.recordTypes.child?.label ?? null,
    fields,
    parentFields: fields,
    childFields: visibleFields(document.recordTypes.child),
    display: {
      ...document.display,
      list: { ...document.display.list, fields: onlyVisible(document.display.list.fields) },
      detail: {
        fields: onlyVisible(document.display.detail.fields),
        graph: document.display.detail.graph ?? 'bar',
      },
      searchFields: onlyVisible(document.display.searchFields),
      filterFields: onlyVisible(document.display.filterFields),
      sortFields: onlyVisible(document.display.sortFields),
    },
  }
}

function toPublicRecord(record: StoredRecord, fields: FieldDefinition[]): PublicRecord {
  const values: RecordValues = {}
  for (const field of fields) {
    if (field.id in record.values) values[field.id] = record.values[field.id] ?? null
  }
  return {
    id: record.id,
    recordType: record.recordType,
    parentId: record.parentId,
    values,
    updatedAt: record.updatedAt,
  }
}

function isEmptyValue(value: RecordValue | undefined): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  )
}

/** Text form used for keyword search and string comparison. */
function valueText(field: FieldDefinition, value: RecordValue | undefined): string {
  if (isEmptyValue(value)) return ''
  switch (field.type) {
    case 'choice': {
      const option = field.options?.find((candidate) => candidate.id === value)
      return option ? `${option.id} ${option.label}` : String(value)
    }
    case 'tags':
      return Array.isArray(value) ? value.join(' ') : ''
    case 'location':
      return typeof value === 'object' && !Array.isArray(value) && value !== null
        ? `${value.latitude},${value.longitude}`
        : ''
    case 'image':
      return ''
    default:
      return String(value)
  }
}

function matchesFilter(
  field: FieldDefinition,
  value: RecordValue | undefined,
  raw: string,
): boolean {
  if (isEmptyValue(value)) return false
  switch (field.type) {
    case 'number': {
      if (typeof value !== 'number') return false
      const [minRaw, maxRaw] = raw.split('..')
      if (maxRaw !== undefined) {
        const min = minRaw === '' ? -Infinity : Number(minRaw)
        const max = maxRaw === '' ? Infinity : Number(maxRaw)
        if (Number.isNaN(min) || Number.isNaN(max)) return false
        return value >= min && value <= max
      }
      const exact = Number(raw)
      return !Number.isNaN(exact) && value === exact
    }
    case 'boolean':
      return value === (raw === 'true')
    case 'tags':
      return (
        Array.isArray(value) &&
        value.some((tag) => typeof tag === 'string' && tag.toLowerCase() === raw.toLowerCase())
      )
    case 'choice':
      return value === raw
    case 'datetime':
      return typeof value === 'string' && value.startsWith(raw)
    default:
      return valueText(field, value).toLowerCase().includes(raw.toLowerCase())
  }
}

function compareValues(
  field: FieldDefinition,
  a: RecordValue | undefined,
  b: RecordValue | undefined,
): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b)
  }
  return valueText(field, a).localeCompare(valueText(field, b))
}

/**
 * Viewer-facing reads: the list is parent records only, and a child
 * is visible only while both the child and its parent are published.
 * Only viewer-visible field values are returned; draft, unpublished
 * and deleted records are indistinguishable from missing ones.
 *
 * Search, filtering, sorting and paging run over the published
 * parents (bounded by the assumed scale of 10,000 records; the
 * status/type index and the JSONB GIN index keep the fetch cheap).
 * Unknown or non-visible filter/sort fields are ignored so a stale
 * bookmark never breaks the viewer. Empty sort values go last in
 * both directions.
 */
export async function listPublicRecords(
  deps: RecordDependencies,
  query: PublicListQuery = {},
): Promise<PublicRecordList> {
  const definition = await getDefinition(deps)
  const site = publicSite(definition.document)
  const byId = new Map(site.fields.map((field) => [field.id, field]))
  const configured = (ids: string[], fallback: FieldDefinition[]) =>
    ids.length > 0
      ? ids.flatMap((id) => {
          const field = byId.get(id)
          return field ? [field] : []
        })
      : fallback
  const searchFields = configured(
    site.display.searchFields,
    site.fields.filter((field) => ['string', 'tags', 'choice'].includes(field.type)),
  )
  const filterable = new Map(
    configured(
      site.display.filterFields,
      site.fields.filter((field) => field.type !== 'image' && field.type !== 'location'),
    ).map((field) => [field.id, field]),
  )
  const sortable = new Map(
    configured(
      site.display.sortFields,
      site.fields.filter((field) => field.type !== 'image' && field.type !== 'location'),
    ).map((field) => [field.id, field]),
  )

  let records = await deps.records.list({ status: 'published', recordType: 'parent' })

  const keyword = query.q?.trim().toLowerCase()
  if (keyword) {
    records = records.filter((record) =>
      searchFields.some((field) =>
        valueText(field, record.values[field.id]).toLowerCase().includes(keyword),
      ),
    )
  }
  for (const filter of query.filters ?? []) {
    const field = filterable.get(filter.fieldId)
    if (!field || filter.value === '') continue
    records = records.filter((record) =>
      matchesFilter(field, record.values[field.id], filter.value),
    )
  }

  const sortField = query.sort ? sortable.get(query.sort) : undefined
  const direction = query.order === 'asc' ? 1 : -1
  records = [...records].sort((a, b) => {
    if (sortField) {
      const aValue = a.values[sortField.id]
      const bValue = b.values[sortField.id]
      const aEmpty = isEmptyValue(aValue)
      const bEmpty = isEmptyValue(bValue)
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1
      if (!aEmpty && !bEmpty) {
        const compared = compareValues(sortField, aValue, bValue)
        if (compared !== 0) return compared * direction
      }
    }
    return b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id)
  })

  const total = records.length
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Math.floor(query.pageSize ?? DEFAULT_PAGE_SIZE)),
  )
  const page = Math.max(1, Math.floor(query.page ?? 1))
  const pageRecords = records.slice((page - 1) * pageSize, page * pageSize)

  let children: PublicRecord[] = []
  if (site.display.list.format === 'tree' && definition.document.recordTypes.child) {
    const parentIds = new Set(pageRecords.map((record) => record.id))
    const publishedChildren = await deps.records.list({
      status: 'published',
      recordType: 'child',
    })
    children = publishedChildren
      .filter((child) => child.parentId !== null && parentIds.has(child.parentId))
      .map((child) => toPublicRecord(child, site.childFields))
  }

  return {
    ...site,
    records: pageRecords.map((record) => toPublicRecord(record, site.fields)),
    children,
    total,
    page,
    pageSize,
  }
}

export async function getPublicRecord(
  deps: RecordDependencies,
  id: string,
): Promise<PublicRecordDetail | null> {
  const record = await deps.records.getById(id)
  if (!record || record.status !== 'published') return null
  const definition = await getDefinition(deps)
  const site = publicSite(definition.document)

  if (record.recordType === 'child') {
    if (!record.parentId || !definition.document.recordTypes.child) return null
    const parent = await deps.records.getById(record.parentId)
    if (!parent || parent.status !== 'published') return null
    return {
      ...site,
      fields: site.childFields,
      record: toPublicRecord(record, site.childFields),
      children: [],
      parent: toPublicRecord(parent, site.fields),
    }
  }

  const children = definition.document.recordTypes.child
    ? await deps.records.list({
        status: 'published',
        recordType: 'child',
        parentId: record.id,
        limit: PUBLIC_LIST_LIMIT,
      })
    : []
  return {
    ...site,
    record: toPublicRecord(record, site.fields),
    children: children.map((child) => toPublicRecord(child, site.childFields)),
    parent: null,
  }
}

export interface PublicSitemap {
  searchInflow: boolean
  /** Published parents, plus children whose parent is also published. */
  entries: { id: string; updatedAt: string }[]
}

/**
 * Sitemap source: draft, unpublished and deleted records never appear,
 * and with search inflow off the entry list is empty so the sitemap
 * excludes the whole site.
 */
export async function getPublicSitemap(deps: RecordDependencies): Promise<PublicSitemap> {
  const definition = await getDefinition(deps)
  if (!definition.document.site.searchInflow) {
    return { searchInflow: false, entries: [] }
  }
  const parents = await deps.records.list({ status: 'published', recordType: 'parent' })
  const parentIds = new Set(parents.map((record) => record.id))
  const children = definition.document.recordTypes.child
    ? await deps.records.list({ status: 'published', recordType: 'child' })
    : []
  const entries = [
    ...parents,
    ...children.filter(
      (child) => child.parentId !== null && parentIds.has(child.parentId),
    ),
  ]
    .map((record) => ({ id: record.id, updatedAt: record.updatedAt }))
    .sort((a, b) => a.id.localeCompare(b.id))
  return { searchInflow: true, entries }
}
