import type { DbOrTransaction } from "@/db";
import { auditLogs } from "@/db/schema";
import type { AuditAction } from "@/types/contracts";

export interface WriteAuditLogParams {
  actorUserId: string;
  action: AuditAction | string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

/**
 * Append-only audit log writer. Never updates or deletes existing rows.
 */
export async function writeAuditLog(
  txOrDb: DbOrTransaction,
  params: WriteAuditLogParams
): Promise<void> {
  await txOrDb.insert(auditLogs).values({
    actorUserId: params.actorUserId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId ?? null,
    details: params.details ?? {},
  });
}
