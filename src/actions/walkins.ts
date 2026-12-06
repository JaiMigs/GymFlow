"use server";

import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { payments, plans, walkInLogs } from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { requireAdmin } from "@/lib/auth";
import { getManilaDayRangeUTC, isValidYmd } from "@/lib/date";
import { writeAuditLog } from "@/lib/services/audit";
import { getReceiptDTOById } from "@/lib/services/member-queries";
import { generateNextReceiptNumber } from "@/lib/services/sequences";
import type { ActionResult, ReceiptDTO } from "@/types/contracts";

const logWalkInSchema = z.object({
  planId: z.string().uuid("Please select a valid walk-in plan."),
  guestName: z
    .string()
    .trim()
    .max(120, "Guest name must not exceed 120 characters.")
    .optional(),
  notes: z
    .string()
    .trim()
    .max(500, "Notes must not exceed 500 characters.")
    .optional(),
});

const getWalkInsFilterSchema = z
  .object({
    fromYmd: z.string().refine(isValidYmd, "Invalid from date.").optional(),
    toYmd: z.string().refine(isValidYmd, "Invalid to date.").optional(),
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
  })
  .optional();

/**
 * Logs a 1-tap walk-in guest visit, generates a sequential cash receipt,
 * and appends a `WALK_IN_LOGGED` audit entry.
 */
export async function logWalkInAction(input: {
  planId: string;
  guestName?: string;
  notes?: string;
}): Promise<ActionResult<{ walkInId: string; receipt: ReceiptDTO }>> {
  try {
    const admin = await requireAdmin();

    const parsed = logWalkInSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { planId, guestName, notes } = parsed.data;
    const cleanGuestName = guestName && guestName.length > 0 ? guestName : null;
    const cleanNotes = notes && notes.length > 0 ? notes : null;

    const txResult = await db.transaction(async (tx) => {
      const [plan] = await tx
        .select()
        .from(plans)
        .where(eq(plans.id, planId))
        .limit(1);

      if (!plan) {
        return {
          error: {
            code: "NOT_FOUND" as const,
            message: "Selected walk-in plan was not found.",
          },
        };
      }

      if (!plan.isActive || plan.planType !== "WALK_IN") {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Selected plan is not an active walk-in plan.",
          },
        };
      }

      const [walkIn] = await tx
        .insert(walkInLogs)
        .values({
          planId: plan.id,
          guestName: cleanGuestName,
          notes: cleanNotes,
          recordedBy: admin.userId,
        })
        .returning({ id: walkInLogs.id });

      const receiptNumber = await generateNextReceiptNumber(tx);

      const [payment] = await tx
        .insert(payments)
        .values({
          receiptNumber,
          paymentType: "WALK_IN",
          memberId: null,
          membershipId: null,
          walkInLogId: walkIn.id,
          planNameSnapshot: plan.name,
          amount: plan.price,
          paymentMethod: "CASH",
          status: "PAID",
          recordedBy: admin.userId,
        })
        .returning({ id: payments.id });

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "WALK_IN_LOGGED",
        entityType: "WALK_IN",
        entityId: walkIn.id,
        details: {
          planId: plan.id,
          planName: plan.name,
          guestName: cleanGuestName,
          receiptNumber,
          amount: plan.price,
        },
      });

      const receipt = await getReceiptDTOById(tx, payment.id);
      if (!receipt) {
        throw new Error("Failed to hydrate walk-in receipt.");
      }

      return {
        data: {
          walkInId: walkIn.id,
          receipt,
        },
      };
    });

    if ("error" in txResult && txResult.error) {
      return {
        ok: false,
        code: txResult.error.code,
        error: txResult.error.message,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/admin/walk-ins");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/reports");
    revalidatePath("/admin/audit-logs");

    return { ok: true, data: txResult.data };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Returns paginated walk-in guest visit logs optionally filtered by PHT date range.
 */
export async function getWalkInsAction(filters?: {
  fromYmd?: string;
  toYmd?: string;
  page?: number;
  pageSize?: number;
}): Promise<
  ActionResult<{
    items: Array<{
      id: string;
      guestName: string | null;
      notes: string | null;
      planName: string;
      amount: string;
      visitedAt: string;
      receiptNumber: string;
    }>;
    total: number;
  }>
> {
  try {
    await requireAdmin();

    const parsed = getWalkInsFilterSchema.safeParse(filters);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const fromYmd = parsed.data?.fromYmd;
    const toYmd = parsed.data?.toYmd;
    const page = parsed.data?.page ?? 1;
    const pageSize = parsed.data?.pageSize ?? 25;
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (fromYmd) {
      conditions.push(
        gte(walkInLogs.visitedAt, getManilaDayRangeUTC(fromYmd).start)
      );
    }
    if (toYmd) {
      conditions.push(
        lt(walkInLogs.visitedAt, getManilaDayRangeUTC(toYmd).endExclusive)
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRows, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(walkInLogs)
        .where(whereClause),
      db
        .select({
          id: walkInLogs.id,
          guestName: walkInLogs.guestName,
          notes: walkInLogs.notes,
          planName: plans.name,
          amount: payments.amount,
          visitedAt: walkInLogs.visitedAt,
          receiptNumber: payments.receiptNumber,
        })
        .from(walkInLogs)
        .innerJoin(plans, eq(walkInLogs.planId, plans.id))
        .innerJoin(payments, eq(payments.walkInLogId, walkInLogs.id))
        .where(whereClause)
        .orderBy(desc(walkInLogs.visitedAt))
        .limit(pageSize)
        .offset(offset),
    ]);

    return {
      ok: true,
      data: {
        items: rows.map((row) => ({
          id: row.id,
          guestName: row.guestName,
          notes: row.notes,
          planName: row.planName,
          amount: row.amount,
          visitedAt: row.visitedAt.toISOString(),
          receiptNumber: row.receiptNumber,
        })),
        total: countRows[0]?.count ?? 0,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}
