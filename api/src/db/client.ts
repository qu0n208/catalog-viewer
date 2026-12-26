import { Pool } from 'pg'

export interface Database {
  check(): Promise<void>
  close(): Promise<void>
}

export function createDatabase(connectionString: string): Database {
  const pool = new Pool({ connectionString })
  return {
    async check() {
      await pool.query('SELECT 1')
    },
    async close() {
      await pool.end()
    },
  }
}
