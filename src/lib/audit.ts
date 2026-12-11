import type { TransactionSql } from "postgres";

export type AuditInput = {
  tenantId: string;
  actorUserId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  beforeData?: unknown;
  afterData?: unknown;
  userAgent?: string | null;
};

export async function writeAudit(tx: TransactionSql, event: AuditInput) {
  await tx.unsafe(
    `INSERT INTO audit_logs
      (tenant_id, actor_user_id, actor_role, action, entity_type, entity_id,
       summary, before_data, after_data, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10)`,
    [
      event.tenantId,
      event.actorUserId ?? null,
      event.actorRole,
      event.action,
      event.entityType,
      event.entityId ?? null,
      event.summary,
      event.beforeData === undefined ? null : JSON.stringify(event.beforeData),
      event.afterData === undefined ? null : JSON.stringify(event.afterData),
      event.userAgent ?? null,
    ]
  );
}
