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
  | { kind: 'forbidden' }
  | { kind: 'not_found' }
  | { kind: 'conflict' }
  | { kind: 'invalid'; issues: RecordValidationIssue[] }

/**
 * Authorization boundary for records: an authenticated actor is
 * required. Edit-scope judgement (own records vs all records) is
 * added with the real authentication mechanism; the checks stay
 * per-operation so that split remains possible.
 */
function requireActor(actor: Actor | null): actor is Actor {
  return actor !== null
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
  if (!requireActor(actor)) return { kind: 'forbidden' }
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
  }
  const issues = await validate(deps, recordType, input.values)
  if (issues.length > 0) return { kind: 'invalid', issues }
  const record = await deps.records.create({
    id: crypto.randomUUID(),
    recordType,
    parentId,
    values: input.values,
    createdBy: actor.id,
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
  if (!requireActor(actor)) return { kind: 'forbidden' }
  const existing = await deps.records.getById(id)
  if (!existing) return { kind: 'not_found' }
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
  const record = await deps.records.update(id, values, actor.id, expectedVersion)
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
  if (!requireActor(actor)) return { kind: 'forbidden' }
  const existing = await deps.records.getById(id)
  if (!existing) return { kind: 'not_found' }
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
  if (!requireActor(actor)) return { kind: 'forbidden' }
  const record = await deps.records.getById(id)
  return record ? { kind: 'ok', record } : { kind: 'not_found' }
}

export type ListRecordsResult =
  | { kind: 'ok'; records: StoredRecord[] }
  | { kind: 'forbidden' }

export async function listRecords(
  deps: RecordDependencies,
  actor: Actor | null,
  filter: { status?: RecordStatus; recordType?: RecordType; parentId?: string } = {},
): Promise<ListRecordsResult> {
  if (!requireActor(actor)) return { kind: 'forbidden' }
  return { kind: 'ok', records: await deps.records.list(filter) }
}

export type RecordHistoryResult =
  | { kind: 'ok'; history: RecordHistoryEntry[] }
  | { kind: 'forbidden' }
  | { kind: 'not_found' }

export async function listRecordHistory(
  deps: RecordDependencies,
  actor: Actor | null,
  id: string,
): Promise<RecordHistoryResult> {
  if (!requireActor(actor)) return { kind: 'forbidden' }
  const existing = await deps.records.getById(id)
  if (!existing) return { kind: 'not_found' }
  return { kind: 'ok', history: await deps.records.listHistory(id) }
}

/** Re-applies a past version as a new version (FR-EDIT-09). */
export async function restoreRecordVersion(
  deps: RecordDependencies,
  actor: Actor | null,
  id: string,
  version: number,
): Promise<RecordResult> {
  if (!requireActor(actor)) return { kind: 'forbidden' }
  const existing = await deps.records.getById(id)
  if (!existing) return { kind: 'not_found' }
  const restored = await deps.records.restoreVersion(id, version, actor.id)
  if (restored === 'conflict') return { kind: 'conflict' }
  return restored ? { kind: 'ok', record: restored } : { kind: 'not_found' }
}
