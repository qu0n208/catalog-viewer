import type { Pool } from 'pg'

/** Audit entries are kept for one year (see docs/design/operations.md). */
export const AUDIT_RETENTION_DAYS = 365

export interface AuditEntry {
  actorId: string | null
  action: string
  targetType: string
  targetId: string | null
  outcome: 'success' | 'failure'
}

export interface AuditRepository {
  record(entry: AuditEntry): Promise<void>
}

export function createAuditRepository(pool: Pool): AuditRepository {
  return {
    async record(entry) {
      await pool.query(
        `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, outcome)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          crypto.randomUUID(),
          entry.actorId,
          entry.action,
          entry.targetType,
          entry.targetId,
          entry.outcome,
        ],
      )
      // Retention is enforced on write so no separate scheduler is
      // required; the created_at index keeps the prune cheap.
      await pool.query(
        `DELETE FROM audit_logs
          WHERE created_at < now() - ($1 || ' days')::interval`,
        [String(AUDIT_RETENTION_DAYS)],
      )
    },
  }
}

/**
 * Best-effort audit recording: the audited operation has already
 * completed when this runs, so a logging failure is reported to the
 * server log instead of turning a successful operation into an error.
 */
export async function recordAudit(
  deps: { audit?: AuditRepository },
  entry: AuditEntry,
): Promise<void> {
  if (!deps.audit) return
  try {
    await deps.audit.record(entry)
  } catch {
    console.error('audit log write failed')
  }
}
