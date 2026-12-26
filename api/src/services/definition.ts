import type { DefinitionRepository, StoredDefinition } from '../db/definitions.js'
import { requireAdmin, type Actor } from './auth.js'
import {
  defaultDefinitionDocument,
  type DefinitionDocument,
} from './definition-schema.js'

export interface DefinitionDependencies {
  definitions: DefinitionRepository
}

export type SaveDefinitionResult =
  | { kind: 'saved'; version: number; document: DefinitionDocument }
  | { kind: 'conflict'; currentVersion: number }
  | { kind: 'forbidden' }

/** Latest definition, or the initial template at version 0 before the
 * first save so the edit screen always has something to start from. */
export async function getDefinition(
  deps: DefinitionDependencies,
): Promise<StoredDefinition> {
  const latest = await deps.definitions.getLatest()
  return latest ?? { version: 0, document: defaultDefinitionDocument() }
}

export async function saveDefinition(
  deps: DefinitionDependencies,
  actor: Actor | null,
  expectedVersion: number,
  document: DefinitionDocument,
): Promise<SaveDefinitionResult> {
  if (!requireAdmin(actor)) return { kind: 'forbidden' }
  const normalized = normalizeDocument(document)
  const version = await deps.definitions.save(expectedVersion, normalized, actor.id)
  if (version === null) {
    const current = await deps.definitions.getLatest()
    return { kind: 'conflict', currentVersion: current?.version ?? 0 }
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
