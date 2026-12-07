import { getDb } from "@/db";
import type { TransactionDatabase } from "@/db/transaction";
import { auditLogs, auditScopeEnum } from "@/db/schema";

type AuditScope = (typeof auditScopeEnum.enumValues)[number];

type AuditInput = {
  scope: AuditScope;
  academyId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
};

/** Writes a required audit event in the caller's transaction. */
export async function writeAuditLogInTransaction(tx: TransactionDatabase, input: AuditInput) {
  await tx.insert(auditLogs).values({
    scope: input.scope,
    academyId: input.academyId ?? null,
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    metadata: input.metadata ?? null,
  });
}

export async function writeAuditLog(input: AuditInput) {
  try {
    await getDb()
      .insert(auditLogs)
      .values({
        scope: input.scope,
        academyId: input.academyId ?? null,
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: input.metadata ?? null,
      });
  } catch (error) {
    console.error("Audit log write failed", error);
  }
}
