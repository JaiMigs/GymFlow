"use server";

import { and, desc, eq, exists, gte, ilike, lt, lte, or, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  attendanceLogs,
  members,
  memberships,
  payments,
  plans,
  walkInLogs,
} from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { requireAdmin } from "@/lib/auth";
import {
  addDaysToYmd,
  diffDaysYmd,
  getManilaDayRangeUTC,
  getManilaHourAndDow,
  getManilaToday,
  isValidYmd,
} from "@/lib/date";
import {
  hydrateMemberListItems,
  mapPaymentsToReceiptDTOs,
} from "@/lib/services/member-queries";
import {
  ensureSettingsInitialized,
  syncExpiredMemberships,
} from "@/lib/services/sync";
import type {
  ActionResult,
  AdminDashboardDTO,
  AttendanceReportDTO,
  IncomeReportDTO,
  MemberStatus,
  MembershipReportDTO,
} from "@/types/contracts";
import { MEMBER_STATUSES } from "@/types/database";

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function formatHourLabel(hour: number): string {
  if (hour === 0) return "12 AM";
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return "12 PM";
  return `${hour - 12} PM`;
}

const dateRangeSchema = z
  .object({
    fromYmd: z.string().refine(isValidYmd, "Invalid start date (YYYY-MM-DD)."),
    toYmd: z.string().refine(isValidYmd, "Invalid end date (YYYY-MM-DD)."),
  })
  .refine((data) => data.fromYmd <= data.toYmd, {
    path: ["toYmd"],
    message: "End date must be on or after start date.",
  })
  .refine(
    (data) =>
      !isValidYmd(data.fromYmd) ||
      !isValidYmd(data.toYmd) ||
      diffDaysYmd(data.toYmd, data.fromYmd) <= 366,
    {
      path: ["toYmd"],
      message: "Date range cannot exceed 366 days.",
    }
  );

const attendanceReportSchema = dateRangeSchema.and(
  z.object({
    search: z.string().trim().max(100).optional(),
  })
);

const membershipReportSchema = dateRangeSchema.and(
  z.object({
    category: z
      .enum([
        "ALL",
        ...MEMBER_STATUSES,
        "EXPIRING_SOON",
        "NEWLY_REGISTERED",
      ] as const)
      .optional(),
  })
);

/**
 * Computes real-time KPIs, member status breakdowns, and recent check-ins
 * for the Super Admin dashboard.
 */
export async function getAdminDashboardAction(): Promise<
  ActionResult<AdminDashboardDTO>
> {
  try {
    await requireAdmin();

    await syncExpiredMemberships(db);
    const settings = await ensureSettingsInitialized(db);

    const todayPht = getManilaToday();
    const cutoffYmd = addDaysToYmd(todayPht, settings.expiringSoonDays);
    const todayRange = getManilaDayRangeUTC(todayPht);
    const monthStartYmd = `${todayPht.slice(0, 8)}01`;
    const monthStart = getManilaDayRangeUTC(monthStartYmd).start;

    const [
      memberCheckInRows,
      walkInCountRows,
      todayRevenueRows,
      monthRevenueRows,
      statusCountRows,
      expiringSoonRows,
      recentMemberLogs,
      recentWalkInRows,
    ] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceLogs)
        .where(
          and(
            gte(attendanceLogs.checkedInAt, todayRange.start),
            lt(attendanceLogs.checkedInAt, todayRange.endExclusive)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(walkInLogs)
        .where(
          and(
            gte(walkInLogs.visitedAt, todayRange.start),
            lt(walkInLogs.visitedAt, todayRange.endExclusive)
          )
        ),
      db
        .select({
          total: sql<string>`coalesce(sum(${payments.amount}), 0)::numeric(12,2)::text`,
        })
        .from(payments)
        .where(
          and(
            eq(payments.status, "PAID"),
            gte(payments.paidAt, todayRange.start),
            lt(payments.paidAt, todayRange.endExclusive)
          )
        ),
      db
        .select({
          total: sql<string>`coalesce(sum(${payments.amount}), 0)::numeric(12,2)::text`,
        })
        .from(payments)
        .where(
          and(
            eq(payments.status, "PAID"),
            gte(payments.paidAt, monthStart),
            lt(payments.paidAt, todayRange.endExclusive)
          )
        ),
      db
        .select({
          status: members.status,
          count: sql<number>`count(*)::int`,
        })
        .from(members)
        .groupBy(members.status),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(members)
        .innerJoin(memberships, eq(memberships.memberId, members.id))
        .where(
          and(
            eq(members.status, "ACTIVE"),
            eq(memberships.status, "ACTIVE"),
            gte(memberships.endDate, todayPht),
            lte(memberships.endDate, cutoffYmd)
          )
        ),
      db
        .select({
          id: attendanceLogs.id,
          fullName: members.fullName,
          gymId: members.gymId,
          method: attendanceLogs.checkInMethod,
          occurredAt: attendanceLogs.checkedInAt,
        })
        .from(attendanceLogs)
        .innerJoin(members, eq(attendanceLogs.memberId, members.id))
        .orderBy(desc(attendanceLogs.checkedInAt))
        .limit(10),
      db
        .select({
          id: walkInLogs.id,
          guestName: walkInLogs.guestName,
          planName: plans.name,
          occurredAt: walkInLogs.visitedAt,
        })
        .from(walkInLogs)
        .innerJoin(plans, eq(walkInLogs.planId, plans.id))
        .orderBy(desc(walkInLogs.visitedAt))
        .limit(10),
    ]);

    const statusCounts: Record<MemberStatus, number> = {
      ACTIVE: 0,
      EXPIRED: 0,
      FROZEN: 0,
      INACTIVE: 0,
    };

    for (const row of statusCountRows) {
      statusCounts[row.status] = row.count;
    }

    const todayMemberCheckIns = memberCheckInRows[0]?.count ?? 0;
    const todayWalkInCheckIns = walkInCountRows[0]?.count ?? 0;

    const mergedRecent = [
      ...recentMemberLogs.map((row) => ({
        id: row.id,
        type: "MEMBER" as const,
        label: row.fullName,
        subLabel: row.gymId,
        method: row.method,
        occurredAtMs: row.occurredAt.getTime(),
        occurredAt: row.occurredAt.toISOString(),
      })),
      ...recentWalkInRows.map((row) => ({
        id: row.id,
        type: "WALK_IN" as const,
        label: row.guestName?.trim() || "Walk-in Guest",
        subLabel: row.planName,
        method: "WALK_IN" as const,
        occurredAtMs: row.occurredAt.getTime(),
        occurredAt: row.occurredAt.toISOString(),
      })),
    ]
      .sort((a, b) => b.occurredAtMs - a.occurredAtMs)
      .slice(0, 10)
      .map((item) => ({
        id: item.id,
        type: item.type,
        label: item.label,
        subLabel: item.subLabel,
        method: item.method,
        occurredAt: item.occurredAt,
      }));

    return {
      ok: true,
      data: {
        todayPht,
        todayCheckInsTotal: todayMemberCheckIns + todayWalkInCheckIns,
        todayMemberCheckIns,
        todayWalkInCheckIns,
        todayCashRevenue: todayRevenueRows[0]?.total ?? "0.00",
        monthCashRevenue: monthRevenueRows[0]?.total ?? "0.00",
        counts: {
          active: statusCounts.ACTIVE,
          expiringSoon: expiringSoonRows[0]?.count ?? 0,
          expired: statusCounts.EXPIRED,
          frozen: statusCounts.FROZEN,
          inactive: statusCounts.INACTIVE,
        },
        expiringSoonDays: settings.expiringSoonDays,
        recentCheckIns: mergedRecent,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Generates an income report (excluding voided payments from revenue totals)
 * grouped by plan and PHT calendar day.
 */
export async function getIncomeReportAction(input: {
  fromYmd: string;
  toYmd: string;
}): Promise<ActionResult<IncomeReportDTO>> {
  try {
    await requireAdmin();

    const parsed = dateRangeSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { fromYmd, toYmd } = parsed.data;
    const start = getManilaDayRangeUTC(fromYmd).start;
    const endExclusive = getManilaDayRangeUTC(toYmd).endExclusive;

    const rangeWhere = and(
      gte(payments.paidAt, start),
      lt(payments.paidAt, endExclusive)
    );
    const paidWhere = and(rangeWhere, eq(payments.status, "PAID"));
    const phtDayExpr = sql<string>`to_char(${payments.paidAt} AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD')`;

    const [summaryRows, voidRows, byPlanRows, dailyRows, paymentRows] =
      await Promise.all([
        db
          .select({
            totalRevenue: sql<string>`coalesce(sum(${payments.amount}), 0)::numeric(12,2)::text`,
            transactionCount: sql<number>`count(*)::int`,
          })
          .from(payments)
          .where(paidWhere),
        db
          .select({
            voidedCount: sql<number>`count(*)::int`,
          })
          .from(payments)
          .where(and(rangeWhere, eq(payments.status, "VOIDED"))),
        db
          .select({
            planName: payments.planNameSnapshot,
            paymentType: payments.paymentType,
            count: sql<number>`count(*)::int`,
            totalAmount: sql<string>`coalesce(sum(${payments.amount}), 0)::numeric(12,2)::text`,
          })
          .from(payments)
          .where(paidWhere)
          .groupBy(payments.planNameSnapshot, payments.paymentType)
          .orderBy(desc(sql`sum(${payments.amount})`)),
        db
          .select({
            date: phtDayExpr,
            totalAmount: sql<string>`coalesce(sum(${payments.amount}), 0)::numeric(12,2)::text`,
            count: sql<number>`count(*)::int`,
          })
          .from(payments)
          .where(paidWhere)
          .groupBy(phtDayExpr)
          .orderBy(phtDayExpr),
        db
          .select()
          .from(payments)
          .where(rangeWhere)
          .orderBy(desc(payments.paidAt))
          .limit(500),
      ]);

    const transactions = await mapPaymentsToReceiptDTOs(db, paymentRows);

    const dailyMap = new Map(
      dailyRows.map((r) => [
        r.date,
        { totalAmount: Number(r.totalAmount), count: r.count },
      ])
    );

    const totalDays = diffDaysYmd(toYmd, fromYmd) + 1;
    const dailySeries: IncomeReportDTO["dailySeries"] = [];

    if (totalDays <= 93) {
      for (let i = 0; i < totalDays; i++) {
        const ymd = addDaysToYmd(fromYmd, i);
        const point = dailyMap.get(ymd);
        dailySeries.push({
          date: ymd,
          totalAmount: point?.totalAmount ?? 0,
          count: point?.count ?? 0,
        });
      }
    } else {
      for (const row of dailyRows) {
        dailySeries.push({
          date: row.date,
          totalAmount: Number(row.totalAmount),
          count: row.count,
        });
      }
    }

    return {
      ok: true,
      data: {
        totalRevenue: summaryRows[0]?.totalRevenue ?? "0.00",
        transactionCount: summaryRows[0]?.transactionCount ?? 0,
        voidedCount: voidRows[0]?.voidedCount ?? 0,
        byPlan: byPlanRows,
        dailySeries,
        transactions,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Generates an attendance and peak-hours breakdown in `Asia/Manila` time.
 */
export async function getAttendanceReportAction(input: {
  fromYmd: string;
  toYmd: string;
  search?: string;
}): Promise<ActionResult<AttendanceReportDTO>> {
  try {
    await requireAdmin();

    const parsed = attendanceReportSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { fromYmd, toYmd } = parsed.data;
    const search = parsed.data.search?.trim() ?? "";
    const start = getManilaDayRangeUTC(fromYmd).start;
    const endExclusive = getManilaDayRangeUTC(toYmd).endExclusive;

    const memberConditions = [
      gte(attendanceLogs.checkedInAt, start),
      lt(attendanceLogs.checkedInAt, endExclusive),
    ];

    if (search.length > 0) {
      const pattern = `%${search}%`;
      memberConditions.push(
        or(ilike(members.fullName, pattern), ilike(members.gymId, pattern))!
      );
    }

    const [memberLogRows, walkInTimestamps] = await Promise.all([
      db
        .select({
          id: attendanceLogs.id,
          gymId: members.gymId,
          fullName: members.fullName,
          method: attendanceLogs.checkInMethod,
          checkedInAt: attendanceLogs.checkedInAt,
        })
        .from(attendanceLogs)
        .innerJoin(members, eq(attendanceLogs.memberId, members.id))
        .where(and(...memberConditions))
        .orderBy(desc(attendanceLogs.checkedInAt)),
      search.length > 0
        ? Promise.resolve([])
        : db
            .select({ visitedAt: walkInLogs.visitedAt })
            .from(walkInLogs)
            .where(
              and(
                gte(walkInLogs.visitedAt, start),
                lt(walkInLogs.visitedAt, endExclusive)
              )
            ),
    ]);

    const dowCounts = new Array<number>(7).fill(0);
    const hourCounts = new Array<number>(24).fill(0);

    for (const row of memberLogRows) {
      const { dayOfWeek, hour } = getManilaHourAndDow(row.checkedInAt);
      dowCounts[dayOfWeek] += 1;
      hourCounts[hour] += 1;
    }

    for (const walkIn of walkInTimestamps) {
      const { dayOfWeek, hour } = getManilaHourAndDow(walkIn.visitedAt);
      dowCounts[dayOfWeek] += 1;
      hourCounts[hour] += 1;
    }

    const memberCheckIns = memberLogRows.length;
    const walkInCheckIns = walkInTimestamps.length;

    return {
      ok: true,
      data: {
        totalCheckIns: memberCheckIns + walkInCheckIns,
        memberCheckIns,
        walkInCheckIns,
        byDayOfWeek: DAY_LABELS.map((day, idx) => ({
          day,
          count: dowCounts[idx],
        })),
        byHour: hourCounts.map((count, hour) => ({
          hour,
          label: formatHourLabel(hour),
          count,
        })),
        memberLogs: memberLogRows.slice(0, 500).map((row) => ({
          id: row.id,
          gymId: row.gymId,
          fullName: row.fullName,
          method: row.method,
          checkedInAt: row.checkedInAt.toISOString(),
        })),
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Generates a membership status summary and filtered member directory report.
 */
export async function getMembershipReportAction(input: {
  fromYmd: string;
  toYmd: string;
  category?:
    | "ALL"
    | MemberStatus
    | "EXPIRING_SOON"
    | "NEWLY_REGISTERED";
}): Promise<ActionResult<MembershipReportDTO>> {
  try {
    await requireAdmin();

    const parsed = membershipReportSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    await syncExpiredMemberships(db);
    const settings = await ensureSettingsInitialized(db);

    const { fromYmd, toYmd } = parsed.data;
    const category = parsed.data.category ?? "ALL";
    const start = getManilaDayRangeUTC(fromYmd).start;
    const endExclusive = getManilaDayRangeUTC(toYmd).endExclusive;

    const todayPht = getManilaToday();
    const cutoffYmd = addDaysToYmd(todayPht, settings.expiringSoonDays);

    const expiringSoonExists = exists(
      db
        .select({ id: memberships.id })
        .from(memberships)
        .where(
          and(
            eq(memberships.memberId, members.id),
            eq(memberships.status, "ACTIVE"),
            gte(memberships.endDate, todayPht),
            lte(memberships.endDate, cutoffYmd)
          )
        )
    );

    const categoryConditions = [];
    if (category === "EXPIRING_SOON") {
      categoryConditions.push(eq(members.status, "ACTIVE"));
      categoryConditions.push(expiringSoonExists);
    } else if (category === "NEWLY_REGISTERED") {
      categoryConditions.push(gte(members.createdAt, start));
      categoryConditions.push(lt(members.createdAt, endExclusive));
    } else if (category !== "ALL") {
      categoryConditions.push(eq(members.status, category));
    }

    const [
      statusCountRows,
      expiringSoonRows,
      newlyRegisteredRows,
      filteredMembers,
    ] = await Promise.all([
      db
        .select({
          status: members.status,
          count: sql<number>`count(*)::int`,
        })
        .from(members)
        .groupBy(members.status),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(members)
        .innerJoin(memberships, eq(memberships.memberId, members.id))
        .where(
          and(
            eq(members.status, "ACTIVE"),
            eq(memberships.status, "ACTIVE"),
            gte(memberships.endDate, todayPht),
            lte(memberships.endDate, cutoffYmd)
          )
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(members)
        .where(
          and(
            gte(members.createdAt, start),
            lt(members.createdAt, endExclusive)
          )
        ),
      db
        .select()
        .from(members)
        .where(
          categoryConditions.length > 0
            ? and(...categoryConditions)
            : undefined
        )
        .orderBy(desc(members.createdAt))
        .limit(500),
    ]);

    const countsByStatus: Record<MemberStatus, number> = {
      ACTIVE: 0,
      EXPIRED: 0,
      FROZEN: 0,
      INACTIVE: 0,
    };
    for (const row of statusCountRows) {
      countsByStatus[row.status] = row.count;
    }

    const memberDTOs = await hydrateMemberListItems(
      db,
      filteredMembers,
      settings.expiringSoonDays
    );

    return {
      ok: true,
      data: {
        counts: {
          active: countsByStatus.ACTIVE,
          expiringSoon: expiringSoonRows[0]?.count ?? 0,
          expired: countsByStatus.EXPIRED,
          frozen: countsByStatus.FROZEN,
          inactive: countsByStatus.INACTIVE,
          newlyRegistered: newlyRegisteredRows[0]?.count ?? 0,
        },
        members: memberDTOs,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}
