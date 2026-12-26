import { Pool } from 'pg'
import { createDefinitionRepository, type DefinitionRepository } from './definitions.js'
import { runMigrations } from './migrations.js'

export interface Database {
  check(): Promise<void>
  migrate(): Promise<void>
  definitions: DefinitionRepository
  close(): Promise<void>
}

export function createDatabase(connectionString: string): Database {
  const pool = new Pool({ connectionString })
  return {
    async check() {
      await pool.query('SELECT 1')
    },
    async migrate() {
      await runMigrations(pool)
    },
    definitions: createDefinitionRepository(pool),
    async close() {
      await pool.end()
    },
  }
}
