import type { Pool, PoolClient } from 'pg'

export type RecordStatus = 'draft' | 'published' | 'unpublished' | 'deleted'
export type RecordType = 'parent' | 'child'
export interface ImageReference { key: string; alt: string }
/** Representative point for a location field (WGS84 degrees). */
export interface LocationValue { latitude: number; longitude: number }
export type RecordValue =
  | string
  | number
  | boolean
  | string[]
  | ImageReference[]
  | LocationValue
  | null
export type RecordValues = Record<string, RecordValue>

/** History versions kept per record (initial value; see FR-EDIT-09). */
export const RECORD_HISTORY_LIMIT = 20

export interface StoredRecord {
  id: string
  recordType: RecordType
  parentId: string | null
  status: RecordStatus
  values: RecordValues
  /** Optimistic-lock version; advances on every save. */
  version: number
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface RecordHistoryEntry {
  recordId: string
  version: number
  recordType: RecordType
  parentId: string | null
  status: RecordStatus
  values: RecordValues
  createdBy: string
  createdAt: string
}

export interface ListRecordsOptions {
  status?: RecordStatus
  limit?: number
  offset?: number
  recordType?: RecordType
  parentId?: string
  createdBy?: string
}

export type RecordWriteResult = StoredRecord | 'conflict' | null

export interface RecordRepository {
  create(record: {
    id: string
    recordType: RecordType
    parentId: string | null
    values: RecordValues
    createdBy: string
  }): Promise<StoredRecord>
  getById(id: string): Promise<StoredRecord | null>
  update(
    id: string,
    values: RecordValues,
    actorId: string,
    expectedVersion?: number,
  ): Promise<RecordWriteResult>
  updateStatus(id: string, status: RecordStatus, actorId: string): Promise<StoredRecord | null>
  deleteWithChildren(id: string, actorId: string): Promise<StoredRecord | null>
  list(options?: ListRecordsOptions): Promise<StoredRecord[]>
  /** Total matching list options (ignoring limit/offset), for paging. */
  count?(options?: ListRecordsOptions): Promise<number>
  listHistory(id: string): Promise<RecordHistoryEntry[]>
  restoreVersion(id: string, version: number, actorId: string): Promise<RecordWriteResult>
  recover(id: string, actorId: string): Promise<RecordWriteResult>
  rewriteValues(
    updates: { id: string; values: RecordValues }[],
    actorId: string,
  ): Promise<void>
}

interface RecordRow {
  id: string
  record_type: RecordType
  parent_id: string | null
  status: RecordStatus
  values: RecordValues
  version: number
  created_by: string
  created_at: Date | string
  updated_at: Date | string
}

interface HistoryRow {
  record_id: string
  version: number
  record_type: RecordType
  parent_id: string | null
  status: RecordStatus
  values: RecordValues
  created_by: string
  created_at: Date | string
}

function toRecord(row: RecordRow): StoredRecord {
  return {
    id: row.id,
    recordType: row.record_type,
    parentId: row.parent_id,
    status: row.status,
    values: row.values,
    version: row.version,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  }
}

function toHistoryEntry(row: HistoryRow): RecordHistoryEntry {
  return {
    recordId: row.record_id,
    version: row.version,
    recordType: row.record_type,
    parentId: row.parent_id,
    status: row.status,
    values: row.values,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
  }
}

const columns =
  'id, record_type, parent_id, status, values, version, created_by, created_at, updated_at'
const historyColumns =
  'record_id, version, record_type, parent_id, status, values, created_by, created_at'

export async function inTransaction<T>(
  pool: Pool,
  run: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await run(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

async function appendHistory(
  client: PoolClient,
  record: StoredRecord,
  actorId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO record_history (${historyColumns})
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, now())
     ON CONFLICT (record_id, version) DO NOTHING`,
    [
      record.id,
      record.version,
      record.recordType,
      record.parentId,
      record.status,
      JSON.stringify(record.values),
      actorId,
    ],
  )
  await client.query(
    `DELETE FROM record_history
      WHERE record_id = $1 AND version <= $2 - ${RECORD_HISTORY_LIMIT}`,
    [record.id, record.version],
  )
}

async function selectRecord(
  client: PoolClient,
  id: string,
  forUpdate = false,
): Promise<StoredRecord | null> {
  const result = await client.query(
    `SELECT ${columns} FROM records WHERE id = $1${forUpdate ? ' FOR UPDATE' : ''}`,
    [id],
  )
  const row = result.rows[0] as RecordRow | undefined
  return row ? toRecord(row) : null
}

async function applySnapshot(
  client: PoolClient,
  current: StoredRecord,
  snapshot: { values: RecordValues; status: RecordStatus; parentId: string | null },
  actorId: string,
): Promise<StoredRecord> {
  const result = await client.query(
    `UPDATE records
        SET values = $2::jsonb, status = $3, parent_id = $4,
            version = version + 1, updated_at = now()
      WHERE id = $1
      RETURNING ${columns}`,
    [current.id, JSON.stringify(snapshot.values), snapshot.status, snapshot.parentId],
  )
  const updated = toRecord(result.rows[0] as RecordRow)
  await appendHistory(client, updated, actorId)
  return updated
}

async function latestNonDeleted(
  client: PoolClient,
  id: string,
): Promise<RecordHistoryEntry | null> {
  const result = await client.query(
    `SELECT ${historyColumns} FROM record_history
      WHERE record_id = $1 AND status <> 'deleted'
      ORDER BY version DESC LIMIT 1`,
    [id],
  )
  const row = result.rows[0] as HistoryRow | undefined
  return row ? toHistoryEntry(row) : null
}

async function recoverChildren(
  client: PoolClient,
  parentId: string,
  actorId: string,
): Promise<void> {
  const result = await client.query(
    `SELECT ${columns} FROM records
      WHERE parent_id = $1 AND status = 'deleted' FOR UPDATE`,
    [parentId],
  )
  for (const row of result.rows as RecordRow[]) {
    const child = toRecord(row)
    const snapshot = await latestNonDeleted(client, child.id)
    await applySnapshot(
      client,
      child,
      snapshot
        ? { values: snapshot.values, status: snapshot.status, parentId }
        : { values: child.values, status: 'draft', parentId },
      actorId,
    )
  }
}

/** Applies value rewrites on an existing transaction client, so a
 * caller can commit them together with other writes (definition save). */
export async function rewriteValuesWithClient(
  client: PoolClient,
  updates: { id: string; values: RecordValues }[],
  actorId: string,
): Promise<void> {
  for (const update of updates) {
    const current = await selectRecord(client, update.id, true)
    if (!current) continue
    await applySnapshot(
      client,
      current,
      { values: update.values, status: current.status, parentId: current.parentId },
      actorId,
    )
  }
}

export function createRecordRepository(pool: Pool): RecordRepository {
  return {
    async create(record) {
      return inTransaction(pool, async (client) => {
        const result = await client.query(
          `INSERT INTO records (id, record_type, parent_id, status, values, created_by)
           VALUES ($1, $2, $3, 'draft', $4::jsonb, $5)
           RETURNING ${columns}`,
          [
            record.id,
            record.recordType,
            record.parentId,
            JSON.stringify(record.values),
            record.createdBy,
          ],
        )
        const created = toRecord(result.rows[0] as RecordRow)
        await appendHistory(client, created, record.createdBy)
        return created
      })
    },
    async getById(id) {
      const result = await pool.query(`SELECT ${columns} FROM records WHERE id = $1`, [id])
      const row = result.rows[0] as RecordRow | undefined
      return row ? toRecord(row) : null
    },
    async update(id, values, actorId, expectedVersion) {
      return inTransaction(pool, async (client) => {
        const current = await selectRecord(client, id, true)
        if (!current) return null
        if (expectedVersion !== undefined && current.version !== expectedVersion) {
          return 'conflict' as const
        }
        return applySnapshot(
          client,
          current,
          { values, status: current.status, parentId: current.parentId },
          actorId,
        )
      })
    },
    async updateStatus(id, status, actorId) {
      return inTransaction(pool, async (client) => {
        const current = await selectRecord(client, id, true)
        if (!current) return null
        return applySnapshot(
          client,
          current,
          { values: current.values, status, parentId: current.parentId },
          actorId,
        )
      })
    },
    async deleteWithChildren(id, actorId) {
      return inTransaction(pool, async (client) => {
        const current = await selectRecord(client, id, true)
        if (!current) return null
        if (current.status === 'deleted') return current
        const children = await client.query(
          `SELECT ${columns} FROM records
            WHERE parent_id = $1 AND status <> 'deleted' FOR UPDATE`,
          [id],
        )
        for (const row of children.rows as RecordRow[]) {
          const child = toRecord(row)
          await applySnapshot(
            client,
            child,
            { values: child.values, status: 'deleted', parentId: child.parentId },
            actorId,
          )
        }
        return applySnapshot(
          client,
          current,
          { values: current.values, status: 'deleted', parentId: current.parentId },
          actorId,
        )
      })
    },
    async list(options = {}) {
      const conditions: string[] = []
      const params: unknown[] = []
      if (options.status) {
        params.push(options.status)
        conditions.push(`status = $${params.length}`)
      }
      if (options.recordType) {
        params.push(options.recordType)
        conditions.push(`record_type = $${params.length}`)
      }
      if (options.parentId) {
        params.push(options.parentId)
        conditions.push(`parent_id = $${params.length}`)
      }
      if (options.createdBy) {
        params.push(options.createdBy)
        conditions.push(`created_by = $${params.length}`)
      }
      const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : ''
      let limitClause = ''
      if (options.limit !== undefined) {
        params.push(options.limit)
        limitClause = ` LIMIT $${params.length}`
      }
      if (options.offset !== undefined) {
        params.push(options.offset)
        limitClause += ` OFFSET $${params.length}`
      }
      const result = await pool.query(
        `SELECT ${columns} FROM records${where} ORDER BY updated_at DESC, id${limitClause}`,
        params,
      )
      return (result.rows as RecordRow[]).map(toRecord)
    },
    async count(options = {}) {
      const conditions: string[] = []
      const params: unknown[] = []
      if (options.status) {
        params.push(options.status)
        conditions.push(`status = $${params.length}`)
      }
      if (options.recordType) {
        params.push(options.recordType)
        conditions.push(`record_type = $${params.length}`)
      }
      if (options.parentId) {
        params.push(options.parentId)
        conditions.push(`parent_id = $${params.length}`)
      }
      if (options.createdBy) {
        params.push(options.createdBy)
        conditions.push(`created_by = $${params.length}`)
      }
      const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : ''
      const result = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM records${where}`,
        params,
      )
      return Number(result.rows[0]?.count ?? 0)
    },
    async listHistory(id) {
      const result = await pool.query(
        `SELECT ${historyColumns} FROM record_history
          WHERE record_id = $1 ORDER BY version DESC LIMIT ${RECORD_HISTORY_LIMIT}`,
        [id],
      )
      return (result.rows as HistoryRow[]).map(toHistoryEntry)
    },
    async restoreVersion(id, version, actorId) {
      return inTransaction(pool, async (client) => {
        const current = await selectRecord(client, id, true)
        if (!current) return null
        const result = await client.query(
          `SELECT ${historyColumns} FROM record_history
            WHERE record_id = $1 AND version = $2`,
          [id, version],
        )
        const row = result.rows[0] as HistoryRow | undefined
        if (!row) return null
        const snapshot = toHistoryEntry(row)
        if (
          current.recordType === 'child' &&
          snapshot.status !== 'deleted' &&
          snapshot.parentId !== null
        ) {
          const parent = await selectRecord(client, snapshot.parentId)
          if (!parent || parent.status === 'deleted') return 'conflict' as const
        }
        const restored = await applySnapshot(
          client,
          current,
          { values: snapshot.values, status: snapshot.status, parentId: snapshot.parentId },
          actorId,
        )
        if (
          current.recordType === 'parent' &&
          current.status === 'deleted' &&
          snapshot.status !== 'deleted'
        ) {
          await recoverChildren(client, id, actorId)
        }
        return restored
      })
    },
    async recover(id, actorId) {
      return inTransaction(pool, async (client) => {
        const current = await selectRecord(client, id, true)
        if (!current) return null
        if (current.status !== 'deleted') return 'conflict' as const
        if (current.recordType === 'child' && current.parentId !== null) {
          const parent = await selectRecord(client, current.parentId)
          if (!parent || parent.status === 'deleted') return 'conflict' as const
        }
        const snapshot = await latestNonDeleted(client, id)
        const recovered = await applySnapshot(
          client,
          current,
          snapshot
            ? { values: snapshot.values, status: snapshot.status, parentId: snapshot.parentId }
            : { values: current.values, status: 'draft', parentId: current.parentId },
          actorId,
        )
        if (current.recordType === 'parent') {
          await recoverChildren(client, id, actorId)
        }
        return recovered
      })
    },
    async rewriteValues(updates, actorId) {
      if (updates.length === 0) return
      await inTransaction(pool, (client) =>
        rewriteValuesWithClient(client, updates, actorId),
      )
    },
  }
}
