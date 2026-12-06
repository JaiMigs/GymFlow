"use server";

import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { attendanceLogs, notifications, payments } from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { requireMember } from "@/lib/auth";
import {
  getMemberListItemById,
  mapPaymentsToReceiptDTOs,
} from "@/lib/services/member-queries";
import {
  ensureSettingsInitialized,
  syncExpiredMemberships,
} from "@/lib/services/sync";
import type {
  ActionResult,
  CheckInMethod,
  GymSettingsDTO,
  MemberListItemDTO,
  NotificationDTO,
  ReceiptDTO,
} from "@/types/contracts";

const paginationSchema = z
  .object({
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
  })
  .optional();

/**
 * Loads the authenticated Member Portal home payload (Digital ID card data,
 * real-time synced membership status, notifications, and gym info).
 */
export async function getMemberPortalHomeAction(): Promise<
  ActionResult<{
    member: MemberListItemDTO;
    unreadNotificationCount: number;
    recentNotifications: NotificationDTO[];
    gymSettings: Pick<GymSettingsDTO, "gymName" | "gymAddress" | "gymContact">;
  }>
> {
  try {
    const session = await requireMember();

    await syncExpiredMemberships(db, session.memberId);
    const settings = await ensureSettingsInitialized(db);

    const [member, recentNotificationRows, unreadRows] = await Promise.all([
      getMemberListItemById(db, session.memberId, settings.expiringSoonDays),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, session.userId))
        .orderBy(desc(notifications.createdAt))
        .limit(10),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, session.userId),
            eq(notifications.isRead, false)
          )
        ),
    ]);

    if (!member) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Member profile not found.",
      };
    }

    return {
      ok: true,
      data: {
        member,
        unreadNotificationCount: unreadRows[0]?.count ?? 0,
        recentNotifications: recentNotificationRows.map((row) => ({
          id: row.id,
          type: row.type,
          title: row.title,
          message: row.message,
          isRead: row.isRead,
          relatedMemberId: row.relatedMemberId,
          createdAt: row.createdAt.toISOString(),
        })),
        gymSettings: {
          gymName: settings.gymName,
          gymAddress: settings.gymAddress,
          gymContact: settings.gymContact,
        },
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Returns paginated check-in attendance logs strictly scoped to the signed-in member.
 */
export async function getMemberAttendanceAction(input?: {
  page?: number;
  pageSize?: number;
}): Promise<
  ActionResult<{
    items: Array<{
      id: string;
      checkInMethod: CheckInMethod;
      checkedInAt: string;
    }>;
    total: number;
  }>
> {
  try {
    const session = await requireMember();

    const parsed = paginationSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const page = parsed.data?.page ?? 1;
    const pageSize = parsed.data?.pageSize ?? 25;
    const offset = (page - 1) * pageSize;

    const [countRows, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceLogs)
        .where(eq(attendanceLogs.memberId, session.memberId)),
      db
        .select({
          id: attendanceLogs.id,
          checkInMethod: attendanceLogs.checkInMethod,
          checkedInAt: attendanceLogs.checkedInAt,
        })
        .from(attendanceLogs)
        .where(eq(attendanceLogs.memberId, session.memberId))
        .orderBy(desc(attendanceLogs.checkedInAt))
        .limit(pageSize)
        .offset(offset),
    ]);

    return {
      ok: true,
      data: {
        items: rows.map((row) => ({
          id: row.id,
          checkInMethod: row.checkInMethod,
          checkedInAt: row.checkedInAt.toISOString(),
        })),
        total: countRows[0]?.count ?? 0,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Returns paginated payment receipts strictly scoped to the signed-in member.
 */
export async function getMemberPaymentsAction(input?: {
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<{ items: ReceiptDTO[]; total: number }>> {
  try {
    const session = await requireMember();

    const parsed = paginationSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const page = parsed.data?.page ?? 1;
    const pageSize = parsed.data?.pageSize ?? 25;
    const offset = (page - 1) * pageSize;

    const [countRows, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(payments)
        .where(eq(payments.memberId, session.memberId)),
      db
        .select()
        .from(payments)
        .where(eq(payments.memberId, session.memberId))
        .orderBy(desc(payments.paidAt))
        .limit(pageSize)
        .offset(offset),
    ]);

    const items = await mapPaymentsToReceiptDTOs(db, rows);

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
