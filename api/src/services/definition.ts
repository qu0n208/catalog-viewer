import type {
  DefinitionRepository,
  DefinitionVersionSummary,
  StoredDefinition,
} from '../db/definitions.js'
import type { RecordRepository } from '../db/records.js'
import {
  planDefinitionChange,
  type DefinitionChangeIssue,
} from './definition-change.js'
import { requireAdmin, type Actor } from './auth.js'
import {
  defaultDefinitionDocument,
  type DefinitionDocument,
} from './definition-schema.js'

export interface DefinitionDependencies {
  definitions: DefinitionRepository
  records: RecordRepository
}

export type SaveDefinitionResult =
  | { kind: 'saved'; version: number; document: DefinitionDocument }
  | { kind: 'conflict'; currentVersion: number }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | {
      kind: 'invalid'
      prohibitions: DefinitionChangeIssue[]
      warnings: DefinitionChangeIssue[]
    }

/** Latest definition, or the initial template at version 0 before the
 * first save so the edit screen always has something to start from. */
export async function getDefinition(
  deps: DefinitionDependencies,
): Promise<StoredDefinition> {
  const latest = await deps.definitions.getLatest()
  return latest ?? { version: 0, document: defaultDefinitionDocument() }
}

export type AdminDefinitionResult<T> =
  | { kind: 'ok'; value: T }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }

function requireAdminActor(actor: Actor | null): 'unauthenticated' | 'forbidden' | null {
  if (!actor) return 'unauthenticated'
  if (!requireAdmin(actor)) return 'forbidden'
  return null
}

/**
 * Export payload (FR-DEF-05). The definition document holds no secrets
 * or IdP settings by construction (those live in environment
 * variables), so the whole document can be carried to another
 * environment and imported there for the same display.
 */
export async function exportDefinition(
  deps: DefinitionDependencies,
  actor: Actor | null,
): Promise<AdminDefinitionResult<StoredDefinition>> {
  const denied = requireAdminActor(actor)
  if (denied) return { kind: denied }
  return { kind: 'ok', value: await getDefinition(deps) }
}

/** Definition history, newest first (FR-DEF-06). */
export async function listDefinitionHistory(
  deps: DefinitionDependencies,
  actor: Actor | null,
): Promise<AdminDefinitionResult<DefinitionVersionSummary[]>> {
  const denied = requireAdminActor(actor)
  if (denied) return { kind: denied }
  return { kind: 'ok', value: await deps.definitions.listVersions(100) }
}

/**
 * Re-applies a past version as a new version (FR-DEF-08). Goes through
 * the same change planning as a normal save, so data-losing restores
 * need warning confirmation and prohibited ones are rejected.
 */
export async function restoreDefinitionVersion(
  deps: DefinitionDependencies,
  actor: Actor | null,
  version: number,
  expectedVersion: number,
  confirmWarnings = false,
): Promise<SaveDefinitionResult | { kind: 'notFound' }> {
  const denied = requireAdminActor(actor)
  if (denied) return { kind: denied }
  const past = await deps.definitions.getVersion(version)
  if (!past) return { kind: 'notFound' }
  return saveDefinition(deps, actor, expectedVersion, past.document, confirmWarnings)
}

export async function saveDefinition(
  deps: DefinitionDependencies,
  actor: Actor | null,
  expectedVersion: number,
  document: DefinitionDocument,
  confirmWarnings = false,
): Promise<SaveDefinitionResult> {
  if (!actor) return { kind: 'unauthenticated' }
  if (!requireAdmin(actor)) return { kind: 'forbidden' }
  const normalized = normalizeDocument(document)
  const current = await getDefinition(deps)
  if (current.version !== expectedVersion) {
    return { kind: 'conflict', currentVersion: current.version }
  }
  // Definition changes are judged against existing records first
  // (FR-DEF-04): prohibited changes never save, and changes that lose
  // values save only after the caller confirmed the warnings.
  const records = await deps.records.list()
  const plan = planDefinitionChange(current.document, normalized, records)
  if (
    plan.prohibitions.length > 0 ||
    (plan.warnings.length > 0 && !confirmWarnings)
  ) {
    return {
      kind: 'invalid',
      prohibitions: plan.prohibitions,
      warnings: plan.warnings,
    }
  }
  // The definition version and the value rewrites commit in one
  // transaction, so a failure cannot leave them inconsistent.
  const version = await deps.definitions.saveWithRewrites(
    expectedVersion,
    normalized,
    plan.rewrites,
    actor.id,
  )
  if (version === null) {
    const latest = await deps.definitions.getLatest()
    return { kind: 'conflict', currentVersion: latest?.version ?? 0 }
  }
  return { kind: 'saved', version, document: normalized }
}

/** Field order follows array position; rewrite it so the stored
 * document is self-consistent regardless of what the client sent. */
function normalizeDocument(document: DefinitionDocument): DefinitionDocument {
  const normalizeFields = <T extends { fields: DefinitionDocument['recordTypes']['parent']['fields'] }>(
    recordType: T,
  ): T => ({
    ...recordType,
    fields: recordType.fields.map((field, index) => ({ ...field, order: index })),
  })
  return {
    ...document,
    recordTypes: {
      parent: normalizeFields(document.recordTypes.parent),
      ...(document.recordTypes.child
        ? { child: normalizeFields(document.recordTypes.child) }
        : {}),
    },
  }
}

/**
 * Definition as unauthenticated viewers may see it: only
 * viewer-visible fields, display references narrowed to those fields,
 * and no permission settings. The full document requires an
 * authenticated actor (see routes/definition.ts).
 */
export function publicDefinitionDocument(document: DefinitionDocument) {
  const visible = (type: DefinitionDocument['recordTypes']['parent']) => ({
    label: type.label,
    fields: type.fields.filter((field) => field.visibleToViewer),
  })
  const parent = visible(document.recordTypes.parent)
  const visibleIds = new Set(parent.fields.map((field) => field.id))
  const narrow = (ids: string[]) => ids.filter((id) => visibleIds.has(id))
  return {
    schemaVersion: document.schemaVersion,
    site: document.site,
    recordTypes: {
      parent,
      ...(document.recordTypes.child
        ? { child: visible(document.recordTypes.child) }
        : {}),
    },
    display: {
      list: { format: document.display.list.format, fields: narrow(document.display.list.fields) },
      detail: {
        fields: narrow(document.display.detail.fields),
        graph: document.display.detail.graph ?? 'bar',
      },
      searchFields: narrow(document.display.searchFields),
      filterFields: narrow(document.display.filterFields),
      sortFields: narrow(document.display.sortFields),
    },
  }
}
