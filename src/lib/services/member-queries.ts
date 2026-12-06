import { desc, eq, inArray, sql } from "drizzle-orm";

import type { DbOrTransaction } from "@/db";
import { members, memberships, payments, plans, walkInLogs } from "@/db/schema";
import { diffDaysYmd, getManilaToday } from "@/lib/date";
import { ensureSettingsInitialized } from "@/lib/services/sync";
import type {
  MemberListItemDTO,
  MembershipSummaryDTO,
  ReceiptDTO,
} from "@/types/contracts";

type MemberRow = typeof members.$inferSelect;
type PaymentRow = typeof payments.$inferSelect;

interface MembershipWithPlanRow {
  id: string;
  memberId: string;
  planId: string;
  planName: string;
  startDate: string;
  endDate: string;
  status: typeof memberships.$inferSelect.status;
  frozenAt: string | null;
  frozenRemainingDays: number | null;
  createdAt: Date;
}

/**
 * Pure mapper converting a member row + its current/latest membership + `expiringSoonDays`
 * into a `MemberListItemDTO`.
 */
export function mapMemberToListItemDTO(
  member: MemberRow,
  membership: MembershipWithPlanRow | null,
  expiringSoonDays: number,
  todayPht: string = getManilaToday()
): MemberListItemDTO {
  let currentMembership: MembershipSummaryDTO | null = null;

  if (membership) {
    let daysRemaining = 0;
    let isExpiringSoon = false;

    if (membership.status === "ACTIVE") {
      daysRemaining = Math.max(0, diffDaysYmd(membership.endDate, todayPht));
      isExpiringSoon =
        member.status === "ACTIVE" &&
        membership.endDate >= todayPht &&
        daysRemaining <= expiringSoonDays;
    } else if (membership.status === "FROZEN") {
      daysRemaining = membership.frozenRemainingDays ?? 0;
      isExpiringSoon = false;
    }

    currentMembership = {
      id: membership.id,
      planId: membership.planId,
      planName: membership.planName,
      startDate: membership.startDate,
      endDate: membership.endDate,
      status: membership.status,
      frozenAt: membership.frozenAt,
      frozenRemainingDays: membership.frozenRemainingDays,
      daysRemaining,
      isExpiringSoon,
    };
  }

  return {
    id: member.id,
    gymId: member.gymId,
    fullName: member.fullName,
    contactNumber: member.contactNumber,
    dateOfBirth: member.dateOfBirth,
    gender: member.gender,
    photoUrl: member.photoUrl,
    status: member.status,
    currentMembership,
    createdAt: member.createdAt.toISOString(),
  };
}

/**
 * Batch-hydrates `MemberListItemDTO[]` for a list of member rows without N+1 queries.
 */
export async function hydrateMemberListItems(
  txOrDb: DbOrTransaction,
  memberRows: MemberRow[],
  expiringSoonDays?: number
): Promise<MemberListItemDTO[]> {
  if (memberRows.length === 0) {
    return [];
  }

  const resolvedExpiringSoonDays =
    expiringSoonDays ?? (await ensureSettingsInitialized(txOrDb)).expiringSoonDays;
  const todayPht = getManilaToday();
  const memberIds = memberRows.map((m) => m.id);

  const membershipRows = await txOrDb
    .select({
      id: memberships.id,
      memberId: memberships.memberId,
      planId: memberships.planId,
      planName: plans.name,
      startDate: memberships.startDate,
      endDate: memberships.endDate,
      status: memberships.status,
      frozenAt: memberships.frozenAt,
      frozenRemainingDays: memberships.frozenRemainingDays,
      createdAt: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(plans, eq(memberships.planId, plans.id))
    .where(inArray(memberships.memberId, memberIds))
    .orderBy(
      sql`CASE WHEN ${memberships.status} IN ('ACTIVE', 'FROZEN') THEN 0 WHEN ${memberships.status} = 'EXPIRED' THEN 1 ELSE 2 END`,
      desc(memberships.endDate),
      desc(memberships.createdAt)
    );

  const bestMembershipByMember = new Map<string, MembershipWithPlanRow>();
  for (const row of membershipRows) {
    if (!bestMembershipByMember.has(row.memberId)) {
      bestMembershipByMember.set(row.memberId, row);
    }
  }

  return memberRows.map((member) =>
    mapMemberToListItemDTO(
      member,
      bestMembershipByMember.get(member.id) ?? null,
      resolvedExpiringSoonDays,
      todayPht
    )
  );
}

/**
 * Fetches and hydrates a single `MemberListItemDTO` by member UUID.
 */
export async function getMemberListItemById(
  txOrDb: DbOrTransaction,
  memberId: string,
  expiringSoonDays?: number
): Promise<MemberListItemDTO | null> {
  const [memberRow] = await txOrDb
    .select()
    .from(members)
    .where(eq(members.id, memberId))
    .limit(1);

  if (!memberRow) {
    return null;
  }

  const [item] = await hydrateMemberListItems(
    txOrDb,
    [memberRow],
    expiringSoonDays
  );
  return item ?? null;
}

/**
 * Batch-hydrates `PaymentRow[]` into `ReceiptDTO[]` using a single settings lookup
 * and batched member/walk-in lookups.
 */
export async function mapPaymentsToReceiptDTOs(
  txOrDb: DbOrTransaction,
  paymentRows: PaymentRow[]
): Promise<ReceiptDTO[]> {
  if (paymentRows.length === 0) {
    return [];
  }

  const settings = await ensureSettingsInitialized(txOrDb);
  const memberIds = Array.from(
    new Set(
      paymentRows
        .map((p) => p.memberId)
        .filter((id): id is string => typeof id === "string")
    )
  );
  const walkInIds = Array.from(
    new Set(
      paymentRows
        .map((p) => p.walkInLogId)
        .filter((id): id is string => typeof id === "string")
    )
  );

  const [memberRows, walkInRows] = await Promise.all([
    memberIds.length > 0
      ? txOrDb
          .select({
            id: members.id,
            gymId: members.gymId,
            fullName: members.fullName,
          })
          .from(members)
          .where(inArray(members.id, memberIds))
      : Promise.resolve([]),
    walkInIds.length > 0
      ? txOrDb
          .select({
            id: walkInLogs.id,
            guestName: walkInLogs.guestName,
          })
          .from(walkInLogs)
          .where(inArray(walkInLogs.id, walkInIds))
      : Promise.resolve([]),
  ]);

  const memberMap = new Map(memberRows.map((m) => [m.id, m]));
  const walkInMap = new Map(walkInRows.map((w) => [w.id, w]));

  return paymentRows.map((payment) => {
    const memberInfo = payment.memberId ? memberMap.get(payment.memberId) : null;
    const walkInInfo = payment.walkInLogId
      ? walkInMap.get(payment.walkInLogId)
      : null;

    const payerName =
      payment.paymentType === "MEMBERSHIP"
        ? memberInfo?.fullName ?? "Member"
        : walkInInfo?.guestName?.trim() || "Walk-in Guest";

    return {
      id: payment.id,
      receiptNumber: payment.receiptNumber,
      paymentType: payment.paymentType,
      memberId: payment.memberId,
      gymId: memberInfo?.gymId ?? null,
      payerName,
      planNameSnapshot: payment.planNameSnapshot,
      amount: payment.amount,
      paymentMethod: payment.paymentMethod,
      status: payment.status,
      voidReason: payment.voidReason,
      voidedAt: payment.voidedAt ? payment.voidedAt.toISOString() : null,
      paidAt: payment.paidAt.toISOString(),
      gymName: settings.gymName,
      gymAddress: settings.gymAddress,
      gymContact: settings.gymContact,
    };
  });
}

/**
 * Fetches a single `ReceiptDTO` by payment UUID.
 */
export async function getReceiptDTOById(
  txOrDb: DbOrTransaction,
  paymentId: string
): Promise<ReceiptDTO | null> {
  const [payment] = await txOrDb
    .select()
    .from(payments)
    .where(eq(payments.id, paymentId))
    .limit(1);

  if (!payment) {
    return null;
  }

  const [dto] = await mapPaymentsToReceiptDTOs(txOrDb, [payment]);
  return dto ?? null;
}

/**
 * Fetches a single `ReceiptDTO` by sequential receipt number (`RCP-YYYYMMDD-0001`).
 */
export async function getReceiptDTOByNumber(
  txOrDb: DbOrTransaction,
  receiptNumber: string
): Promise<ReceiptDTO | null> {
  const [payment] = await txOrDb
    .select()
    .from(payments)
    .where(eq(payments.receiptNumber, receiptNumber))
    .limit(1);

  if (!payment) {
    return null;
  }

  const [dto] = await mapPaymentsToReceiptDTOs(txOrDb, [payment]);
  return dto ?? null;
}
