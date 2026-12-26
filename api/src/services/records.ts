import type {
  RecordRepository,
  RecordStatus,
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
  values: RecordValues,
): Promise<RecordValidationIssue[]> {
  const definition = await getDefinition(deps)
  return validateRecordValues(definition.document.recordTypes.parent.fields, values)
}

export async function createRecord(
  deps: RecordDependencies,
  actor: Actor | null,
  values: RecordValues,
): Promise<RecordResult> {
  if (!requireActor(actor)) return { kind: 'forbidden' }
  const issues = await validate(deps, values)
  if (issues.length > 0) return { kind: 'invalid', issues }
  const record = await deps.records.create({
    id: crypto.randomUUID(),
    values,
    createdBy: actor.id,
  })
  return { kind: 'ok', record }
}

export async function updateRecord(
  deps: RecordDependencies,
  actor: Actor | null,
  id: string,
  values: RecordValues,
): Promise<RecordResult> {
  if (!requireActor(actor)) return { kind: 'forbidden' }
  const issues = await validate(deps, values)
  if (issues.length > 0) return { kind: 'invalid', issues }
  const record = await deps.records.update(id, values)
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
  status?: RecordStatus,
): Promise<ListRecordsResult> {
  if (!requireActor(actor)) return { kind: 'forbidden' }
  return { kind: 'ok', records: await deps.records.list(status) }
}
