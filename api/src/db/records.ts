import type { Pool } from 'pg'

export type RecordStatus = 'draft' | 'published' | 'unpublished' | 'deleted'

export type RecordValue = string | number | boolean | string[] | null
export type RecordValues = Record<string, RecordValue>

export interface StoredRecord {
  id: string
  status: RecordStatus
  values: RecordValues
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface RecordRepository {
  create(record: { id: string; values: RecordValues; createdBy: string }): Promise<StoredRecord>
  getById(id: string): Promise<StoredRecord | null>
  update(id: string, values: RecordValues): Promise<StoredRecord | null>
  updateStatus(id: string, status: RecordStatus): Promise<StoredRecord | null>
  list(status?: RecordStatus, limit?: number): Promise<StoredRecord[]>
}

interface RecordRow {
  id: string
  status: RecordStatus
  values: RecordValues
  created_by: string
  created_at: Date | string
  updated_at: Date | string
}

function toRecord(row: RecordRow): StoredRecord {
  return {
    id: row.id,
    status: row.status,
    values: row.values,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  }
}

const columns = 'id, status, values, created_by, created_at, updated_at'

export function createRecordRepository(pool: Pool): RecordRepository {
  return {
    async create(record) {
      const result = await pool.query(
        `INSERT INTO records (id, status, values, created_by)
         VALUES ($1, 'draft', $2::jsonb, $3)
         RETURNING ${columns}`,
        [record.id, JSON.stringify(record.values), record.createdBy],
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
    async list(status, limit) {
      const limitClause = limit !== undefined ? ' LIMIT $2' : ''
      const result = status
        ? await pool.query(
            `SELECT ${columns} FROM records WHERE status = $1 ORDER BY updated_at DESC, id${limitClause}`,
            limit !== undefined ? [status, limit] : [status],
          )
        : await pool.query(
            `SELECT ${columns} FROM records ORDER BY updated_at DESC, id${limit !== undefined ? ' LIMIT $1' : ''}`,
            limit !== undefined ? [limit] : [],
          )
      return (result.rows as RecordRow[]).map(toRecord)
    },
  }
}
