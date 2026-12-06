"use server";

import { and, desc, eq, gte, ilike, lt, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { members, payments, walkInLogs } from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { requireAdmin, requireSession } from "@/lib/auth";
import { getManilaDayRangeUTC, isValidYmd } from "@/lib/date";
import { writeAuditLog } from "@/lib/services/audit";
import {
  getReceiptDTOById,
  getReceiptDTOByNumber,
  mapPaymentsToReceiptDTOs,
} from "@/lib/services/member-queries";
import type {
  ActionResult,
  PaymentStatus,
  PaymentType,
  ReceiptDTO,
} from "@/types/contracts";
import { PAYMENT_STATUSES, PAYMENT_TYPES } from "@/types/database";

const getPaymentsFilterSchema = z
  .object({
    fromYmd: z.string().refine(isValidYmd, "Invalid from date.").optional(),
    toYmd: z.string().refine(isValidYmd, "Invalid to date.").optional(),
    paymentType: z.enum(["ALL", ...PAYMENT_TYPES] as const).optional(),
    status: z.enum(["ALL", ...PAYMENT_STATUSES] as const).optional(),
    search: z.string().trim().max(100).optional(),
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
  })
  .optional();

const voidPaymentSchema = z.object({
  paymentId: z.string().uuid("Invalid payment ID."),
  voidReason: z
    .string()
    .trim()
    .min(5, "Void reason must be at least 5 characters.")
    .max(500, "Void reason must not exceed 500 characters."),
});

/**
 * Queries the cash payments ledger with PHT date-range, type, status, search,
 * and pagination filters.
 */
export async function getPaymentsAction(filters?: {
  fromYmd?: string;
  toYmd?: string;
  paymentType?: PaymentType | "ALL";
  status?: PaymentStatus | "ALL";
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<{ items: ReceiptDTO[]; total: number }>> {
  try {
    await requireAdmin();

    const parsed = getPaymentsFilterSchema.safeParse(filters);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const fromYmd = parsed.data?.fromYmd;
    const toYmd = parsed.data?.toYmd;
    const paymentType = parsed.data?.paymentType ?? "ALL";
    const status = parsed.data?.status ?? "ALL";
    const search = parsed.data?.search?.trim() ?? "";
    const page = parsed.data?.page ?? 1;
    const pageSize = parsed.data?.pageSize ?? 25;
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (fromYmd) {
      conditions.push(gte(payments.paidAt, getManilaDayRangeUTC(fromYmd).start));
    }
    if (toYmd) {
      conditions.push(
        lt(payments.paidAt, getManilaDayRangeUTC(toYmd).endExclusive)
      );
    }
    if (paymentType !== "ALL") {
      conditions.push(eq(payments.paymentType, paymentType));
    }
    if (status !== "ALL") {
      conditions.push(eq(payments.status, status));
    }
    if (search.length > 0) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(payments.receiptNumber, pattern),
          ilike(payments.planNameSnapshot, pattern),
          ilike(members.fullName, pattern),
          ilike(members.gymId, pattern),
          ilike(walkInLogs.guestName, pattern)
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRows, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(payments)
        .leftJoin(members, eq(payments.memberId, members.id))
        .leftJoin(walkInLogs, eq(payments.walkInLogId, walkInLogs.id))
        .where(whereClause),
      db
        .select({ payment: payments })
        .from(payments)
        .leftJoin(members, eq(payments.memberId, members.id))
        .leftJoin(walkInLogs, eq(payments.walkInLogId, walkInLogs.id))
        .where(whereClause)
        .orderBy(desc(payments.paidAt))
        .limit(pageSize)
        .offset(offset),
    ]);

    const items = await mapPaymentsToReceiptDTOs(
      db,
      rows.map((r) => r.payment)
    );

    return {
      ok: true,
      data: {
        items,
        total: countRows[0]?.count ?? 0,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Voids a `PAID` cash payment with a mandatory reason (minimum 5 characters),
 * preserving the ledger row and writing a `PAYMENT_VOIDED` audit log entry.
 */
export async function voidPaymentAction(input: {
  paymentId: string;
  voidReason: string;
}): Promise<ActionResult<ReceiptDTO>> {
  try {
    const admin = await requireAdmin();

    const parsed = voidPaymentSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { paymentId, voidReason } = parsed.data;

    const txResult = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, paymentId))
        .for("update")
        .limit(1);

      if (!existing) {
        return {
          error: { code: "NOT_FOUND" as const, message: "Payment not found." },
        };
      }

      if (existing.status === "VOIDED") {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Payment is already voided.",
          },
        };
      }

      await tx
        .update(payments)
        .set({
          status: "VOIDED",
          voidReason,
          voidedAt: new Date(),
        })
        .where(eq(payments.id, existing.id));

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "PAYMENT_VOIDED",
        entityType: "PAYMENT",
        entityId: existing.id,
        details: {
          receiptNumber: existing.receiptNumber,
          paymentType: existing.paymentType,
          amount: existing.amount,
          voidReason,
        },
      });

      const receipt = await getReceiptDTOById(tx, existing.id);
      if (!receipt) {
        throw new Error("Failed to hydrate voided receipt.");
      }

      return { data: receipt };
    });

    if ("error" in txResult && txResult.error) {
      return {
        ok: false,
        code: txResult.error.code,
        error: txResult.error.message,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/reports");
    revalidatePath("/admin/audit-logs");
    revalidatePath("/member/payments");

    return { ok: true, data: txResult.data };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Retrieves a receipt by sequential receipt number (`RCP-YYYYMMDD-0001`).
 * Super Admins can view any receipt; Members can only view their own receipts.
 */
export async function getReceiptByNumberAction(
  receiptNumber: string
): Promise<ActionResult<ReceiptDTO>> {
  try {
    const session = await requireSession();

    const normalized = receiptNumber.trim().toUpperCase();
    if (!normalized) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Receipt number is required.",
      };
    }

    const receipt = await getReceiptDTOByNumber(db, normalized);
    if (!receipt) {
      return { ok: false, code: "NOT_FOUND", error: "Receipt not found." };
    }

    if (
      session.role === "MEMBER" &&
      receipt.memberId !== session.memberId
    ) {
      return {
        ok: false,
        code: "FORBIDDEN",
        error: "You do not have permission to view this receipt.",
      };
    }

    return { ok: true, data: receipt };
  } catch (err) {
    return handleActionError(err);
  }
}
