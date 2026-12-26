import type { Pool } from 'pg'

export type RecordStatus = 'draft' | 'published' | 'unpublished' | 'deleted'
export type RecordType = 'parent' | 'child'

export type RecordValue = string | number | boolean | string[] | null
export type RecordValues = Record<string, RecordValue>

export interface StoredRecord {
  id: string
  recordType: RecordType
  parentId: string | null
  status: RecordStatus
  values: RecordValues
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface ListRecordsOptions {
  status?: RecordStatus
  limit?: number
  recordType?: RecordType
  parentId?: string
}

export interface RecordRepository {
  create(record: {
    id: string
    recordType: RecordType
    parentId: string | null
    values: RecordValues
    createdBy: string
  }): Promise<StoredRecord>
  getById(id: string): Promise<StoredRecord | null>
  update(id: string, values: RecordValues): Promise<StoredRecord | null>
  updateStatus(id: string, status: RecordStatus): Promise<StoredRecord | null>
  /** Logically delete a record; deleting a parent deletes its children too. */
  deleteWithChildren(id: string): Promise<StoredRecord | null>
  list(options?: ListRecordsOptions): Promise<StoredRecord[]>
}

interface RecordRow {
  id: string
  record_type: RecordType
  parent_id: string | null
  status: RecordStatus
  values: RecordValues
  created_by: string
  created_at: Date | string
  updated_at: Date | string
}

function toRecord(row: RecordRow): StoredRecord {
  return {
    id: row.id,
    recordType: row.record_type,
    parentId: row.parent_id,
    status: row.status,
    values: row.values,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  }
}

const columns =
  'id, record_type, parent_id, status, values, created_by, created_at, updated_at'

export function createRecordRepository(pool: Pool): RecordRepository {
  return {
    async create(record) {
      const result = await pool.query(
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
      return toRecord(result.rows[0] as RecordRow)
    },
    async getById(id) {
      const result = await pool.query(`SELECT ${columns} FROM records WHERE id = $1`, [id])
      const row = result.rows[0] as RecordRow | undefined
      return row ? toRecord(row) : null
    },
    async update(id, values) {
      const result = await pool.query(
        `UPDATE records SET values = $2::jsonb, updated_at = now()
         WHERE id = $1
         RETURNING ${columns}`,
        [id, JSON.stringify(values)],
      )
      const row = result.rows[0] as RecordRow | undefined
      return row ? toRecord(row) : null
    },
    async updateStatus(id, status) {
      const result = await pool.query(
        `UPDATE records SET status = $2, updated_at = now()
         WHERE id = $1
         RETURNING ${columns}`,
        [id, status],
      )
      const row = result.rows[0] as RecordRow | undefined
      return row ? toRecord(row) : null
    },
    async deleteWithChildren(id) {
      const result = await pool.query(
        `UPDATE records SET status = 'deleted', updated_at = now()
         WHERE (id = $1 OR parent_id = $1) AND status <> 'deleted'
         RETURNING ${columns}`,
        [id],
      )
      const rows = result.rows as RecordRow[]
      const deleted = rows.find((row) => row.id === id)
      if (deleted) return toRecord(deleted)
      const existing = await pool.query(
        `SELECT ${columns} FROM records WHERE id = $1`,
        [id],
      )
      const row = existing.rows[0] as RecordRow | undefined
      return row ? toRecord(row) : null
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
      const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : ''
      let limitClause = ''
      if (options.limit !== undefined) {
        params.push(options.limit)
        limitClause = ` LIMIT $${params.length}`
      }
      const result = await pool.query(
        `SELECT ${columns} FROM records${where} ORDER BY updated_at DESC, id${limitClause}`,
        params,
      )
      return (result.rows as RecordRow[]).map(toRecord)
    },
  }
}
