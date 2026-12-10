import { newId } from './crypto';

/** Append-only audit trail. `data` must not contain personal data (ids and enums only). */
export function auditStmt(
  db: D1Database,
  action: string,
  opts: {
    actorUserId?: string | null;
    businessId?: string | null;
    targetType?: string;
    targetId?: string;
    data?: unknown;
  },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO audit_logs (id, business_id, actor_user_id, action, target_type, target_id, data_json, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    )
    .bind(
      newId(),
      opts.businessId ?? null,
      opts.actorUserId ?? null,
      action,
      opts.targetType ?? null,
      opts.targetId ?? null,
      opts.data === undefined ? null : JSON.stringify(opts.data),
      Date.now(),
    );
}
