import type {
  RecordHistoryEntry,
  RecordRepository,
  RecordStatus,
  RecordType,
  RecordValues,
  StoredRecord,
} from '../db/records.js'
import type { Actor } from './auth.js'
import { getDefinition, type DefinitionDependencies } from './definition.js'
import {
  validateRecordValues,
  type RecordValidationIssue,
} from './record-validation.js'

export interface RecordDependencies extends DefinitionDependencies {
  records: RecordRepository
}

export type RecordResult =
  | { kind: 'ok'; record: StoredRecord }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'not_found' }
  | { kind: 'conflict' }
  | { kind: 'invalid'; issues: RecordValidationIssue[] }

type RecordOperation = 'edit' | 'delete' | 'restore'

/**
 * Per-operation authorization. Administrators may do everything;
 * editors follow the metadata editor scope (initially one setting
 * common to edit/publish/unpublish/delete, with deleteScope reserved
 * for a future split). History restore is administrator-only.
 */
async function authorize(
  deps: RecordDependencies,
  actor: Actor | null,
  operation: RecordOperation,
  record?: StoredRecord,
): Promise<'ok' | 'unauthenticated' | 'forbidden'> {
  if (!actor) return 'unauthenticated'
  if (actor.role === 'admin') return 'ok'
  if (operation === 'restore') return 'forbidden'
  if (!record) return 'ok'
  const definition = await getDefinition(deps)
  const scope =
    operation === 'delete'
      ? (definition.document.permissions.deleteScope ??
        definition.document.permissions.editorScope)
      : definition.document.permissions.editorScope
  return scope === 'all' || record.createdBy === actor.id ? 'ok' : 'forbidden'
}

async function validate(
  deps: RecordDependencies,
  recordType: RecordType,
  values: RecordValues,
  requireRequired = false,
): Promise<RecordValidationIssue[]> {
  const definition = await getDefinition(deps)
  const typeDefinition = definition.document.recordTypes[recordType]
  if (!typeDefinition) {
    return [
      {
        fieldId: 'recordType',
        code: 'unknown_record_type',
        message: 'The child record type is not defined',
      },
    ]
  }
  return validateRecordValues(typeDefinition.fields, values, { requireRequired })
}

/** Removes duplicate tags (exact match after trim) before saving. */
async function dedupeTags(
  deps: RecordDependencies,
  recordType: RecordType,
  values: RecordValues,
): Promise<RecordValues> {
  const definition = await getDefinition(deps)
  const fields = definition.document.recordTypes[recordType]?.fields ?? []
  const result = { ...values }
  for (const field of fields) {
    if (field.type !== 'tags') continue
    const value = result[field.id]
    if (!Array.isArray(value)) continue
    result[field.id] = [
      ...new Set(
        value
          .filter((tag): tag is string => typeof tag === 'string')
          .map((tag) => tag.trim())
          .filter((tag) => tag !== ''),
      ),
    ]
  }
  return result
}

export interface CreateRecordInput {
  values: RecordValues
  recordType?: RecordType
  parentId?: string | null
}

export async function createRecord(
  deps: RecordDependencies,
  actor: Actor | null,
  input: CreateRecordInput,
): Promise<RecordResult> {
  const auth = await authorize(deps, actor, 'edit')
  if (auth !== 'ok') return { kind: auth }
  const recordType = input.recordType ?? 'parent'
  const parentId = input.parentId ?? null
  // A child belongs to exactly one existing, non-deleted parent; a
  // parent has no parent. Shape errors are reported like value errors.
  if (recordType === 'parent' && parentId !== null) {
    return {
      kind: 'invalid',
      issues: [
        { fieldId: 'parentId', code: 'invalid_parent', message: 'Parent records have no parent' },
      ],
    }
  }
  if (recordType === 'child') {
    if (parentId === null) {
      return {
        kind: 'invalid',
        issues: [
          { fieldId: 'parentId', code: 'required', message: 'Child records need a parent' },
        ],
      }
    }
    const parent = await deps.records.getById(parentId)
    if (!parent || parent.recordType !== 'parent' || parent.status === 'deleted') {
      return {
        kind: 'invalid',
        issues: [
          {
            fieldId: 'parentId',
            code: 'invalid_parent',
            message: 'Parent record does not exist or is deleted',
          },
        ],
      }
    }
    const parentAuth = await authorize(deps, actor, 'edit', parent)
    if (parentAuth !== 'ok') return { kind: parentAuth }
  }
  const issues = await validate(deps, recordType, input.values)
  if (issues.length > 0) return { kind: 'invalid', issues }
  const record = await deps.records.create({
    id: crypto.randomUUID(),
    recordType,
    parentId,
    values: await dedupeTags(deps, recordType, input.values),
    createdBy: (actor as Actor).id,
  })
  return { kind: 'ok', record }
}

export async function updateRecord(
  deps: RecordDependencies,
  actor: Actor | null,
  id: string,
  values: RecordValues,
  expectedVersion?: number,
): Promise<RecordResult> {
  if (!actor) return { kind: 'unauthenticated' }
  const existing = await deps.records.getById(id)
  if (!existing) return { kind: 'not_found' }
  const auth = await authorize(deps, actor, 'edit', existing)
  if (auth !== 'ok') return { kind: auth }
  // Published records reflect edits immediately, so an edit must not
  // empty a required field; drafts may stay incomplete.
  const issues = await validate(
    deps,
    existing.recordType,
    values,
    existing.status === 'published',
  )
  if (issues.length > 0) return { kind: 'invalid', issues }
  if (expectedVersion !== undefined && existing.version !== expectedVersion) {
    return { kind: 'conflict' }
  }
  const record = await deps.records.update(
    id,
    await dedupeTags(deps, existing.recordType, values),
    actor.id,
    expectedVersion,
  )
  if (record === 'conflict') return { kind: 'conflict' }
  return record ? { kind: 'ok', record } : { kind: 'not_found' }
}

export type RecordStatusAction = 'publish' | 'unpublish' | 'delete' | 'recover'

const nextStatus: Record<Exclude<RecordStatusAction, 'recover'>, RecordStatus> = {
  publish: 'published',
  unpublish: 'unpublished',
  delete: 'deleted',
}

/**
 * Publication-state transitions. Publishing re-validates the stored
 * values against the latest definition including required fields, so
 * a definition change cannot let stale values go public. Deleted
 * records cannot be published or unpublished; `recover` restores the
 * pre-delete version, with children when the record is a parent.
 */
export async function changeRecordStatus(
  deps: RecordDependencies,
  actor: Actor | null,
  id: string,
  action: RecordStatusAction,
): Promise<RecordResult> {
  if (!actor) return { kind: 'unauthenticated' }
  const existing = await deps.records.getById(id)
  if (!existing) return { kind: 'not_found' }
  const auth = await authorize(
    deps,
    actor,
    action === 'delete' || action === 'recover' ? 'delete' : 'edit',
    existing,
  )
  if (auth !== 'ok') return { kind: auth }
  if (action === 'recover') {
    if (existing.status !== 'deleted') return { kind: 'conflict' }
    const recovered = await deps.records.recover(id, actor.id)
    if (recovered === 'conflict') return { kind: 'conflict' }
    return recovered ? { kind: 'ok', record: recovered } : { kind: 'not_found' }
  }
  if (existing.status === 'deleted' && action !== 'delete') return { kind: 'conflict' }
  if (action === 'unpublish' && existing.status !== 'published') {
    return { kind: 'conflict' }
  }
  if (action === 'publish') {
    const issues = await validate(deps, existing.recordType, existing.values, true)
    if (issues.length > 0) return { kind: 'invalid', issues }
  }
  // Deleting a parent logically deletes its children in the same
  // operation; `recover` brings the pair back together.
  const record =
    action === 'delete'
      ? await deps.records.deleteWithChildren(id, actor.id)
      : await deps.records.updateStatus(id, nextStatus[action], actor.id)
  return record ? { kind: 'ok', record } : { kind: 'not_found' }
}

export async function getRecord(
  deps: RecordDependencies,
  actor: Actor | null,
  id: string,
): Promise<RecordResult> {
  if (!actor) return { kind: 'unauthenticated' }
  const record = await deps.records.getById(id)
  if (!record) return { kind: 'not_found' }
  const auth = await authorize(deps, actor, 'edit', record)
  if (auth !== 'ok') return { kind: auth }
  return { kind: 'ok', record }
}

export type ListRecordsResult =
  | { kind: 'ok'; records: StoredRecord[]; total: number; page: number; pageSize: number }
  | { kind: 'unauthenticated' }

/** Admin list paging: default 20, at most 100 per page. */
export const ADMIN_LIST_DEFAULT_PAGE_SIZE = 20
export const ADMIN_LIST_MAX_PAGE_SIZE = 100

export async function listRecords(
  deps: RecordDependencies,
  actor: Actor | null,
  filter: {
    status?: RecordStatus
    recordType?: RecordType
    parentId?: string
    page?: number
    pageSize?: number
  } = {},
): Promise<ListRecordsResult> {
  if (!actor) return { kind: 'unauthenticated' }
  const page = Math.max(1, filter.page ?? 1)
  const pageSize = Math.min(
    ADMIN_LIST_MAX_PAGE_SIZE,
    Math.max(1, filter.pageSize ?? ADMIN_LIST_DEFAULT_PAGE_SIZE),
  )
  let createdBy: string | undefined
  if (actor.role !== 'admin') {
    const definition = await getDefinition(deps)
    if (definition.document.permissions.editorScope !== 'all') {
      createdBy = actor.id
    }
  }
  const options = {
    status: filter.status,
    recordType: filter.recordType,
    parentId: filter.parentId,
    createdBy,
  }
  const total = deps.records.count
    ? await deps.records.count(options)
    : (await deps.records.list(options)).length
  const records = await deps.records.list({
    ...options,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  })
  return { kind: 'ok', records, total, page, pageSize }
}

export type RecordHistoryResult =
  | { kind: 'ok'; history: RecordHistoryEntry[] }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'not_found' }

export async function listRecordHistory(
  deps: RecordDependencies,
  actor: Actor | null,
  id: string,
): Promise<RecordHistoryResult> {
  if (!actor) return { kind: 'unauthenticated' }
  const existing = await deps.records.getById(id)
  if (!existing) return { kind: 'not_found' }
  const auth = await authorize(deps, actor, 'edit', existing)
  if (auth !== 'ok') return { kind: auth }
  return { kind: 'ok', history: await deps.records.listHistory(id) }
}

/** Re-applies a past version as a new version (FR-EDIT-09). */
export async function restoreRecordVersion(
  deps: RecordDependencies,
  actor: Actor | null,
  id: string,
  version: number,
): Promise<RecordResult> {
  if (!actor) return { kind: 'unauthenticated' }
  const existing = await deps.records.getById(id)
  if (!existing) return { kind: 'not_found' }
  const auth = await authorize(deps, actor, 'restore', existing)
  if (auth !== 'ok') return { kind: auth }
  const restored = await deps.records.restoreVersion(id, version, actor.id)
  if (restored === 'conflict') return { kind: 'conflict' }
  return restored ? { kind: 'ok', record: restored } : { kind: 'not_found' }
}

export interface TagSuggestion { value: string; count: number }
export type ListTagsResult =
  | { kind: 'ok'; tags: Record<string, TagSuggestion[]> }
  | { kind: 'unauthenticated' }
  | { kind: 'invalid'; issues: RecordValidationIssue[] }

/** Candidates per tags field: in-use values, usage count desc then name, cap 100. */
export async function listExistingTags(
  deps: RecordDependencies,
  actor: Actor | null,
  recordType: RecordType,
): Promise<ListTagsResult> {
  if (!actor) return { kind: 'unauthenticated' }
  const definition = await getDefinition(deps)
  const typeDefinition = definition.document.recordTypes[recordType]
  if (!typeDefinition) {
    return { kind: 'invalid', issues: [{ fieldId: 'recordType', code: 'unknown_record_type', message: 'The child record type is not defined' }] }
  }
  const tagFields = typeDefinition.fields.filter((f) => f.type === 'tags')
  let records = (await deps.records.list({ recordType })).filter((r) => r.status !== 'deleted')
  if (actor.role !== 'admin' && definition.document.permissions.editorScope !== 'all') {
    records = records.filter((r) => r.createdBy === actor.id)
  }
  const tags: Record<string, TagSuggestion[]> = {}
  for (const field of tagFields) {
    const counts = new Map<string, number>()
    for (const record of records) {
      const value = record.values[field.id]
      if (!Array.isArray(value)) continue
      for (const tag of new Set(value.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean))) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1)
      }
    }
    tags[field.id] = [...counts].map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).slice(0, 100)
  }
  return { kind: 'ok', tags }
}
