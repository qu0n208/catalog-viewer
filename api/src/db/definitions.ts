import type { Pool } from 'pg'
import type { DefinitionDocument } from '../services/definition-schema.js'

export interface StoredDefinition {
  version: number
  document: DefinitionDocument
}

export interface DefinitionRepository {
  getLatest(): Promise<StoredDefinition | null>
  /**
   * Inserts `document` as version `expectedVersion + 1` only when the
   * current latest version still equals `expectedVersion`. Returns the
   * new version, or null when another save won the race (conflict).
   */
  save(
    expectedVersion: number,
    document: DefinitionDocument,
    createdBy: string,
  ): Promise<number | null>
}

export function createDefinitionRepository(pool: Pool): DefinitionRepository {
  return {
    async getLatest() {
      const result = await pool.query(
        'SELECT version, document FROM metadata_definitions ORDER BY version DESC LIMIT 1',
      )
      const row = result.rows[0] as StoredDefinition | undefined
      return row ?? null
    },
    async save(expectedVersion, document, createdBy) {
      const result = await pool.query(
        `INSERT INTO metadata_definitions (version, document, created_by)
         SELECT $1, $2::jsonb, $3
         WHERE (SELECT COALESCE(MAX(version), 0) FROM metadata_definitions) = $4
         RETURNING version`,
        [expectedVersion + 1, JSON.stringify(document), createdBy, expectedVersion],
      )
      const row = result.rows[0] as { version: number } | undefined
      return row ? row.version : null
    },
  }
}
