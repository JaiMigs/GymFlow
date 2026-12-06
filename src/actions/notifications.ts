"use server";

import { and, desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { notifications } from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { requireSession } from "@/lib/auth";
import type { ActionResult, NotificationDTO } from "@/types/contracts";

const limitSchema = z.number().int().min(1).max(100).optional();
const notificationIdSchema = z.string().uuid("Invalid notification ID.");

/**
 * Returns the signed-in user's notifications and unread count.
 */
export async function getNotificationsAction(limit?: number): Promise<
  ActionResult<{
    items: NotificationDTO[];
    unreadCount: number;
  }>
> {
  try {
    const session = await requireSession();

    const parsedLimit = limitSchema.safeParse(limit);
    if (!parsedLimit.success) {
      return validationError(parsedLimit.error);
    }

    const safeLimit = parsedLimit.data ?? 20;

    const [rows, unreadRows] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, session.userId))
        .orderBy(desc(notifications.createdAt))
        .limit(safeLimit),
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

    return {
      ok: true,
      data: {
        items: rows.map((row) => ({
          id: row.id,
          type: row.type,
          title: row.title,
          message: row.message,
          isRead: row.isRead,
          relatedMemberId: row.relatedMemberId,
          createdAt: row.createdAt.toISOString(),
        })),
        unreadCount: unreadRows[0]?.count ?? 0,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Marks a single notification owned by the current user as read.
 */
export async function markNotificationReadAction(
  notificationId: string
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requireSession();

    const parsedId = notificationIdSchema.safeParse(notificationId);
    if (!parsedId.success) {
      return validationError(parsedId.error);
    }

    const updated = await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.id, parsedId.data),
          eq(notifications.userId, session.userId)
        )
      )
      .returning({ id: notifications.id });

    if (updated.length === 0) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Notification not found.",
      };
    }

    revalidatePath("/admin");
    revalidatePath("/member");

    return { ok: true, data: { id: updated[0].id } };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Marks all unread notifications for the current user as read.
 */
export async function markAllNotificationsReadAction(): Promise<
  ActionResult<{ updatedCount: number }>
> {
  try {
    const session = await requireSession();

    const updated = await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.userId, session.userId),
          eq(notifications.isRead, false)
        )
      )
      .returning({ id: notifications.id });

    revalidatePath("/admin");
    revalidatePath("/member");

    return { ok: true, data: { updatedCount: updated.length } };
  } catch (err) {
    return handleActionError(err);
  }
}
