import type { RecordValues } from '../db/records.js'
import { getDefinition } from './definition.js'
import type { DefinitionDocument, FieldDefinition } from './definition-schema.js'
import type { RecordDependencies } from './records.js'

/** Upper bound for the viewer list until full paging is implemented. */
export const PUBLIC_LIST_LIMIT = 100

export interface PublicRecord {
  id: string
  values: RecordValues
  updatedAt: string
}

export interface PublicSite {
  site: DefinitionDocument['site']
  parentLabel: string
  fields: FieldDefinition[]
  display: DefinitionDocument['display']
}

export interface PublicRecordList extends PublicSite {
  records: PublicRecord[]
}

export interface PublicRecordDetail extends PublicSite {
  record: PublicRecord
}

function publicSite(document: DefinitionDocument): PublicSite {
  const fields = document.recordTypes.parent.fields
    .filter((field) => field.visibleToViewer)
    .sort((a, b) => a.order - b.order)
  const visibleIds = new Set(fields.map((field) => field.id))
  const onlyVisible = (ids: string[]) => ids.filter((id) => visibleIds.has(id))
  return {
    site: document.site,
    parentLabel: document.recordTypes.parent.label,
    fields,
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

function toPublicRecord(
  record: { id: string; values: RecordValues; updatedAt: string },
  fields: FieldDefinition[],
): PublicRecord {
  const values: RecordValues = {}
  for (const field of fields) {
    if (field.id in record.values) values[field.id] = record.values[field.id] ?? null
  }
  return { id: record.id, values, updatedAt: record.updatedAt }
}

/**
 * Viewer-facing reads: published records only, and only values of
 * fields marked visible to viewers. Draft, unpublished and deleted
 * records are indistinguishable from missing ones.
 */
export async function listPublicRecords(
  deps: RecordDependencies,
): Promise<PublicRecordList> {
  const definition = await getDefinition(deps)
  const site = publicSite(definition.document)
  const records = await deps.records.list('published', PUBLIC_LIST_LIMIT)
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
  return { ...site, record: toPublicRecord(record, site.fields) }
}
