import { and, asc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";

import { db, type DbOrTransaction } from "@/db";
import { gymSettings, members, memberships, notifications, users } from "@/db/schema";
import {
  addDaysToYmd,
  diffDaysYmd,
  formatManilaDate,
  getManilaToday,
} from "@/lib/date";
import { writeAuditLog } from "@/lib/services/audit";

/**
 * Ensures the singleton `gym_settings (id = 1)` row exists and returns it.
 */
export async function ensureSettingsInitialized(
  txOrDb: DbOrTransaction = db
): Promise<typeof gymSettings.$inferSelect> {
  const [existing] = await txOrDb
    .select()
    .from(gymSettings)
    .where(eq(gymSettings.id, 1))
    .limit(1);

  if (existing) {
    return existing;
  }

  await txOrDb
    .insert(gymSettings)
    .values({ id: 1 })
    .onConflictDoNothing({ target: gymSettings.id });

  const [created] = await txOrDb
    .select()
    .from(gymSettings)
    .where(eq(gymSettings.id, 1))
    .limit(1);

  if (!created) {
    throw new Error("Failed to initialize gym_settings singleton row.");
  }

  return created;
}

/**
 * Transitions overdue `ACTIVE` memberships (`end_date < todayPht`) to `EXPIRED`,
 * updates corresponding `ACTIVE` member profiles, and inserts deduped `EXPIRED` alerts.
 */
export async function syncExpiredMemberships(
  txOrDb: DbOrTransaction = db,
  memberId?: string
): Promise<{ expiredCount: number; affectedMemberIds: string[] }> {
  const todayPht = getManilaToday();
  const now = new Date();

  const whereClause = memberId
    ? and(
        eq(memberships.status, "ACTIVE"),
        lt(memberships.endDate, todayPht),
        eq(memberships.memberId, memberId)
      )
    : and(eq(memberships.status, "ACTIVE"), lt(memberships.endDate, todayPht));

  const expiredRows = await txOrDb
    .update(memberships)
    .set({
      status: "EXPIRED",
      updatedAt: now,
    })
    .where(whereClause)
    .returning({
      id: memberships.id,
      memberId: memberships.memberId,
      endDate: memberships.endDate,
    });

  if (expiredRows.length === 0) {
    return { expiredCount: 0, affectedMemberIds: [] };
  }

  const affectedMemberIds = Array.from(
    new Set(expiredRows.map((row) => row.memberId))
  );

  await txOrDb
    .update(members)
    .set({
      status: "EXPIRED",
      updatedAt: now,
    })
    .where(
      and(
        inArray(members.id, affectedMemberIds),
        eq(members.status, "ACTIVE")
      )
    );

  const [memberInfos, adminUsers] = await Promise.all([
    txOrDb
      .select({
        id: members.id,
        userId: members.userId,
        gymId: members.gymId,
        fullName: members.fullName,
      })
      .from(members)
      .where(inArray(members.id, affectedMemberIds)),
    txOrDb
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "SUPER_ADMIN"), eq(users.isActive, true))),
  ]);

  const memberById = new Map(memberInfos.map((m) => [m.id, m]));
  const notificationRows: Array<typeof notifications.$inferInsert> = [];

  for (const row of expiredRows) {
    const memberInfo = memberById.get(row.memberId);
    if (!memberInfo) {
      continue;
    }

    const dedupKey = `EXPIRED:${row.memberId}:${row.endDate}`;
    const formattedEnd = formatManilaDate(row.endDate);

    notificationRows.push({
      userId: memberInfo.userId,
      type: "EXPIRED",
      title: "Membership Expired",
      message: `Your gym membership expired on ${formattedEnd}. Please visit the front desk to renew.`,
      relatedMemberId: memberInfo.id,
      dedupKey,
    });

    for (const admin of adminUsers) {
      notificationRows.push({
        userId: admin.id,
        type: "EXPIRED",
        title: "Member Membership Expired",
        message: `${memberInfo.fullName} (${memberInfo.gymId}) membership expired on ${formattedEnd}.`,
        relatedMemberId: memberInfo.id,
        dedupKey,
      });
    }
  }

  if (notificationRows.length > 0) {
    await txOrDb
      .insert(notifications)
      .values(notificationRows)
      .onConflictDoNothing({
        target: [notifications.userId, notifications.dedupKey],
        where: sql`${notifications.dedupKey} IS NOT NULL`,
      });
  }

  return {
    expiredCount: expiredRows.length,
    affectedMemberIds,
  };
}

/**
 * Creates deduped `EXPIRING_SOON` alerts for members and active Super Admins
 * when `end_date` falls within `[todayPht, todayPht + expiringSoonDays]`.
 */
export async function generateExpiringSoonNotifications(
  txOrDb: DbOrTransaction = db
): Promise<number> {
  const settings = await ensureSettingsInitialized(txOrDb);
  const todayPht = getManilaToday();
  const cutoffYmd = addDaysToYmd(todayPht, settings.expiringSoonDays);

  const expiringRows = await txOrDb
    .select({
      memberId: members.id,
      memberUserId: members.userId,
      gymId: members.gymId,
      fullName: members.fullName,
      endDate: memberships.endDate,
    })
    .from(memberships)
    .innerJoin(members, eq(memberships.memberId, members.id))
    .where(
      and(
        eq(memberships.status, "ACTIVE"),
        eq(members.status, "ACTIVE"),
        gte(memberships.endDate, todayPht),
        lte(memberships.endDate, cutoffYmd)
      )
    );

  if (expiringRows.length === 0) {
    return 0;
  }

  const adminUsers = await txOrDb
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "SUPER_ADMIN"), eq(users.isActive, true)));

  const notificationRows: Array<typeof notifications.$inferInsert> = [];

  for (const row of expiringRows) {
    const dedupKey = `EXPIRING_SOON:${row.memberId}:${row.endDate}`;
    const daysLeft = Math.max(0, diffDaysYmd(row.endDate, todayPht));
    const formattedEnd = formatManilaDate(row.endDate);
    const countdownText =
      daysLeft === 0
        ? "today"
        : `in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`;

    notificationRows.push({
      userId: row.memberUserId,
      type: "EXPIRING_SOON",
      title: "Membership Expiring Soon",
      message: `Your gym membership expires ${countdownText} (${formattedEnd}). Renew at the front desk to avoid interruption.`,
      relatedMemberId: row.memberId,
      dedupKey,
    });

    for (const admin of adminUsers) {
      notificationRows.push({
        userId: admin.id,
        type: "EXPIRING_SOON",
        title: "Membership Expiring Soon",
        message: `${row.fullName} (${row.gymId}) membership expires ${countdownText} (${formattedEnd}).`,
        relatedMemberId: row.memberId,
        dedupKey,
      });
    }
  }

  if (notificationRows.length === 0) {
    return 0;
  }

  const inserted = await txOrDb
    .insert(notifications)
    .values(notificationRows)
    .onConflictDoNothing({
      target: [notifications.userId, notifications.dedupKey],
      where: sql`${notifications.dedupKey} IS NOT NULL`,
    })
    .returning({ id: notifications.id });

  return inserted.length;
}

/**
 * Executes the daily synchronization pipeline (expiration sweep, expiring-soon alerts,
 * and audit log ping) inside a single transaction.
 */
export async function runDailySync(): Promise<{
  todayPht: string;
  expiredCount: number;
  expiringSoonNotificationsCreated: number;
}> {
  const todayPht = getManilaToday();

  return db.transaction(async (tx) => {
    await ensureSettingsInitialized(tx);
    const { expiredCount } = await syncExpiredMemberships(tx);
    const expiringSoonNotificationsCreated =
      await generateExpiringSoonNotifications(tx);

    const [systemActor] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, "SUPER_ADMIN"))
      .orderBy(asc(users.createdAt))
      .limit(1);

    if (systemActor) {
      await writeAuditLog(tx, {
        actorUserId: systemActor.id,
        action: "DAILY_SYNC_EXECUTED",
        entityType: "SYSTEM",
        entityId: todayPht,
        details: {
          todayPht,
          expiredCount,
          expiringSoonNotificationsCreated,
        },
      });
    }

    return {
      todayPht,
      expiredCount,
      expiringSoonNotificationsCreated,
    };
  });
}
