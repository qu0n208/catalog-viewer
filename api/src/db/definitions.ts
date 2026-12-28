import type { Pool, PoolClient } from 'pg'
import {
  inTransaction,
  rewriteValuesWithClient,
  type RecordValues,
} from './records.js'
import type { DefinitionDocument } from '../services/definition-schema.js'

export interface StoredDefinition {
  version: number
  document: DefinitionDocument
}

export interface DefinitionVersionSummary {
  version: number
  createdBy: string
  createdAt: string
}

export interface DefinitionRepository {
  getLatest(): Promise<StoredDefinition | null>
  /** Past versions, newest first, for history listing (FR-DEF-06). */
  listVersions(limit: number): Promise<DefinitionVersionSummary[]>
  getVersion(version: number): Promise<StoredDefinition | null>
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
  /**
   * Like `save`, but applies existing-record value rewrites in the
   * same transaction: either the new definition version and every
   * rewrite commit together, or (on failure or version conflict)
   * neither does.
   */
  saveWithRewrites(
    expectedVersion: number,
    document: DefinitionDocument,
    rewrites: { id: string; values: RecordValues }[],
    createdBy: string,
  ): Promise<number | null>
}

async function insertDefinition(
  client: PoolClient,
  expectedVersion: number,
  document: DefinitionDocument,
  createdBy: string,
): Promise<number | null> {
  const result = await client.query(
    `INSERT INTO metadata_definitions (version, document, created_by)
     SELECT $1, $2::jsonb, $3
     WHERE (SELECT COALESCE(MAX(version), 0) FROM metadata_definitions) = $4
     RETURNING version`,
    [expectedVersion + 1, JSON.stringify(document), createdBy, expectedVersion],
  )
  const row = result.rows[0] as { version: number } | undefined
  return row ? row.version : null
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
    async listVersions(limit) {
      const result = await pool.query(
        `SELECT version, created_by AS "createdBy",
                created_at AS "createdAt"
         FROM metadata_definitions ORDER BY version DESC LIMIT $1`,
        [limit],
      )
      return (result.rows as { version: number; createdBy: string; createdAt: Date }[]).map(
        (row) => ({
          version: row.version,
          createdBy: row.createdBy,
          createdAt: new Date(row.createdAt).toISOString(),
        }),
      )
    },
    async getVersion(version) {
      const result = await pool.query(
        'SELECT version, document FROM metadata_definitions WHERE version = $1',
        [version],
      )
      const row = result.rows[0] as StoredDefinition | undefined
      return row ?? null
    },
    async save(expectedVersion, document, createdBy) {
      const client = await pool.connect()
      try {
        return await insertDefinition(client, expectedVersion, document, createdBy)
      } finally {
        client.release()
      }
    },
    async saveWithRewrites(expectedVersion, document, rewrites, createdBy) {
      return inTransaction(pool, async (client) => {
        const version = await insertDefinition(
          client,
          expectedVersion,
          document,
          createdBy,
        )
        if (version === null) return null
        await rewriteValuesWithClient(client, rewrites, createdBy)
        return version
      })
    },
  }
}
