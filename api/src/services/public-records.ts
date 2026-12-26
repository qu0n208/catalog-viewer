import type { RecordType, RecordValues, StoredRecord } from '../db/records.js'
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
}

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
      detail: { fields: onlyVisible(document.display.detail.fields) },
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

/**
 * Viewer-facing reads: the list is parent records only, and a child
 * is visible only while both the child and its parent are published.
 * Only viewer-visible field values are returned; draft, unpublished
 * and deleted records are indistinguishable from missing ones.
 */
export async function listPublicRecords(
  deps: RecordDependencies,
): Promise<PublicRecordList> {
  const definition = await getDefinition(deps)
  const site = publicSite(definition.document)
  const records = await deps.records.list({
    status: 'published',
    recordType: 'parent',
    limit: PUBLIC_LIST_LIMIT,
  })
  return {
    ...site,
    records: records.map((record) => toPublicRecord(record, site.fields)),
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
