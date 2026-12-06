"use server";

import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { requireAdmin } from "@/lib/auth";
import { getManilaDayRangeUTC, isValidYmd } from "@/lib/date";
import {
  AUDIT_ACTIONS,
  type ActionResult,
  type AuditAction,
  type AuditLogItemDTO,
} from "@/types/contracts";

const auditFiltersSchema = z
  .object({
    action: z.enum(["ALL", ...AUDIT_ACTIONS] as const).optional(),
    fromYmd: z.string().refine(isValidYmd, "Invalid from date.").optional(),
    toYmd: z.string().refine(isValidYmd, "Invalid to date.").optional(),
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
  })
  .optional();

/**
 * Returns paginated append-only audit log entries for Super Admin accountability review.
 */
export async function getAuditLogsAction(filters?: {
  action?: AuditAction | "ALL";
  fromYmd?: string;
  toYmd?: string;
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<{ items: AuditLogItemDTO[]; total: number }>> {
  try {
    await requireAdmin();

    const parsed = auditFiltersSchema.safeParse(filters);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const action = parsed.data?.action ?? "ALL";
    const fromYmd = parsed.data?.fromYmd;
    const toYmd = parsed.data?.toYmd;
    const page = parsed.data?.page ?? 1;
    const pageSize = parsed.data?.pageSize ?? 25;
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (action !== "ALL") {
      conditions.push(eq(auditLogs.action, action));
    }
    if (fromYmd) {
      conditions.push(
        gte(auditLogs.createdAt, getManilaDayRangeUTC(fromYmd).start)
      );
    }
    if (toYmd) {
      conditions.push(
        lt(auditLogs.createdAt, getManilaDayRangeUTC(toYmd).endExclusive)
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRows, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(auditLogs)
        .where(whereClause),
      db
        .select({
          id: auditLogs.id,
          actorUsername: users.username,
          action: auditLogs.action,
          entityType: auditLogs.entityType,
          entityId: auditLogs.entityId,
          details: auditLogs.details,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .innerJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt))
        .limit(pageSize)
        .offset(offset),
    ]);

    return {
      ok: true,
      data: {
        items: rows.map((row) => ({
          id: row.id,
          actorUsername: row.actorUsername,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          details: row.details,
          createdAt: row.createdAt.toISOString(),
        })),
        total: countRows[0]?.count ?? 0,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}
