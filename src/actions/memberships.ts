"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import {
  members,
  memberships,
  notifications,
  payments,
  plans,
} from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { requireAdmin } from "@/lib/auth";
import {
  addDaysToYmd,
  diffDaysYmd,
  formatManilaDate,
  formatPhp,
  getManilaToday,
} from "@/lib/date";
import { writeAuditLog } from "@/lib/services/audit";
import {
  getMemberListItemById,
  getReceiptDTOById,
} from "@/lib/services/member-queries";
import { generateNextReceiptNumber } from "@/lib/services/sequences";
import { syncExpiredMemberships } from "@/lib/services/sync";
import type {
  ActionResult,
  MemberListItemDTO,
  ReceiptDTO,
} from "@/types/contracts";

const renewSchema = z.object({
  memberId: z.string().uuid("Invalid member ID."),
  planId: z.string().uuid("Please select a valid membership plan."),
});

const memberIdSchema = z.string().uuid("Invalid member ID.");

/**
 * Renews a member's subscription (Early Renewal extends existing `end_date`;
 * Late Renewal starts a new cycle today), records cash payment + receipt,
 * notifies the member, and logs `MEMBERSHIP_RENEWED`.
 */
export async function renewMembershipAction(input: {
  memberId: string;
  planId: string;
}): Promise<
  ActionResult<{
    member: MemberListItemDTO;
    receipt: ReceiptDTO;
    renewalType: "EARLY" | "LATE";
  }>
> {
  try {
    const admin = await requireAdmin();

    const parsed = renewSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { memberId, planId } = parsed.data;

    const txResult = await db.transaction(async (tx) => {
      await syncExpiredMemberships(tx, memberId);

      const [member] = await tx
        .select()
        .from(members)
        .where(eq(members.id, memberId))
        .for("update")
        .limit(1);

      if (!member) {
        return {
          error: { code: "NOT_FOUND" as const, message: "Member not found." },
        };
      }

      if (member.status === "INACTIVE") {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Archived member cannot be renewed.",
          },
        };
      }

      if (member.status === "FROZEN") {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Frozen membership must be unfrozen before renewing.",
          },
        };
      }

      const [plan] = await tx
        .select()
        .from(plans)
        .where(eq(plans.id, planId))
        .limit(1);

      if (!plan) {
        return {
          error: {
            code: "NOT_FOUND" as const,
            message: "Selected membership plan was not found.",
          },
        };
      }

      if (
        !plan.isActive ||
        plan.planType !== "MEMBERSHIP" ||
        !plan.durationDays ||
        plan.durationDays <= 0
      ) {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Selected plan is not an active membership plan.",
          },
        };
      }

      const todayPht = getManilaToday();
      const now = new Date();

      const [activeMembership] = await tx
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.memberId, member.id),
            eq(memberships.status, "ACTIVE")
          )
        )
        .limit(1);

      let renewalType: "EARLY" | "LATE";
      let targetMembershipId: string;
      let resultingEndDate: string;

      if (
        member.status === "ACTIVE" &&
        activeMembership &&
        activeMembership.endDate >= todayPht
      ) {
        renewalType = "EARLY";
        resultingEndDate = addDaysToYmd(
          activeMembership.endDate,
          plan.durationDays
        );
        await tx
          .update(memberships)
          .set({
            planId: plan.id,
            endDate: resultingEndDate,
            updatedAt: now,
          })
          .where(eq(memberships.id, activeMembership.id));

        targetMembershipId = activeMembership.id;
      } else {
        renewalType = "LATE";

        if (activeMembership) {
          await tx
            .update(memberships)
            .set({ status: "EXPIRED", updatedAt: now })
            .where(eq(memberships.id, activeMembership.id));
        }

        const startDate = todayPht;
        resultingEndDate = addDaysToYmd(todayPht, plan.durationDays);

        const [newMembership] = await tx
          .insert(memberships)
          .values({
            memberId: member.id,
            planId: plan.id,
            startDate,
            endDate: resultingEndDate,
            status: "ACTIVE",
          })
          .returning({ id: memberships.id });

        await tx
          .update(members)
          .set({ status: "ACTIVE", updatedAt: now })
          .where(eq(members.id, member.id));

        targetMembershipId = newMembership.id;
      }

      const receiptNumber = await generateNextReceiptNumber(tx);

      const [payment] = await tx
        .insert(payments)
        .values({
          receiptNumber,
          paymentType: "MEMBERSHIP",
          memberId: member.id,
          membershipId: targetMembershipId,
          walkInLogId: null,
          planNameSnapshot: plan.name,
          amount: plan.price,
          paymentMethod: "CASH",
          status: "PAID",
          recordedBy: admin.userId,
        })
        .returning({ id: payments.id });

      await tx.insert(notifications).values({
        userId: member.userId,
        type: "RENEWED",
        title: "Membership Renewed",
        message: `Your ${plan.name} membership was renewed (${formatPhp(plan.price)}). Valid until ${formatManilaDate(resultingEndDate)}.`,
        relatedMemberId: member.id,
        dedupKey: null,
      });

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "MEMBERSHIP_RENEWED",
        entityType: "MEMBERSHIP",
        entityId: targetMembershipId,
        details: {
          memberId: member.id,
          gymId: member.gymId,
          planId: plan.id,
          planName: plan.name,
          renewalType,
          newEndDate: resultingEndDate,
          receiptNumber,
          amount: plan.price,
        },
      });

      const [memberDTO, receiptDTO] = await Promise.all([
        getMemberListItemById(tx, member.id),
        getReceiptDTOById(tx, payment.id),
      ]);

      if (!memberDTO || !receiptDTO) {
        throw new Error("Failed to hydrate renewed membership or receipt.");
      }

      return {
        data: {
          member: memberDTO,
          receipt: receiptDTO,
          renewalType,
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
    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${memberId}`);
    revalidatePath("/admin/payments");
    revalidatePath("/admin/reports");
    revalidatePath("/admin/audit-logs");
    revalidatePath("/member");
    revalidatePath("/member/payments");

    return { ok: true, data: txResult.data };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Freezes an `ACTIVE` membership, banking remaining calendar days into `frozen_remaining_days`.
 */
export async function freezeMembershipAction(
  memberId: string
): Promise<ActionResult<MemberListItemDTO>> {
  try {
    const admin = await requireAdmin();

    const parsedId = memberIdSchema.safeParse(memberId);
    if (!parsedId.success) {
      return validationError(parsedId.error);
    }

    const txResult = await db.transaction(async (tx) => {
      await syncExpiredMemberships(tx, parsedId.data);

      const [member] = await tx
        .select()
        .from(members)
        .where(eq(members.id, parsedId.data))
        .for("update")
        .limit(1);

      if (!member) {
        return {
          error: { code: "NOT_FOUND" as const, message: "Member not found." },
        };
      }

      if (member.status !== "ACTIVE") {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Only active memberships can be frozen.",
          },
        };
      }

      const [activeMembership] = await tx
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.memberId, member.id),
            eq(memberships.status, "ACTIVE")
          )
        )
        .limit(1);

      if (!activeMembership) {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Only active memberships can be frozen.",
          },
        };
      }

      const todayPht = getManilaToday();
      const now = new Date();
      const frozenRemainingDays = Math.max(
        0,
        diffDaysYmd(activeMembership.endDate, todayPht)
      );

      await tx
        .update(memberships)
        .set({
          status: "FROZEN",
          frozenAt: todayPht,
          frozenRemainingDays,
          updatedAt: now,
        })
        .where(eq(memberships.id, activeMembership.id));

      await tx
        .update(members)
        .set({
          status: "FROZEN",
          updatedAt: now,
        })
        .where(eq(members.id, member.id));

      await tx.insert(notifications).values({
        userId: member.userId,
        type: "FROZEN",
        title: "Membership Frozen",
        message: `Your membership was frozen on ${formatManilaDate(todayPht)} with ${frozenRemainingDays} remaining day${frozenRemainingDays === 1 ? "" : "s"} banked.`,
        relatedMemberId: member.id,
        dedupKey: null,
      });

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "MEMBERSHIP_FROZEN",
        entityType: "MEMBERSHIP",
        entityId: activeMembership.id,
        details: {
          memberId: member.id,
          gymId: member.gymId,
          frozenAt: todayPht,
          frozenRemainingDays,
        },
      });

      const dto = await getMemberListItemById(tx, member.id);
      if (!dto) {
        throw new Error("Failed to hydrate frozen member.");
      }

      return { data: dto };
    });

    if ("error" in txResult && txResult.error) {
      return {
        ok: false,
        code: txResult.error.code,
        error: txResult.error.message,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${parsedId.data}`);
    revalidatePath("/admin/reports");
    revalidatePath("/member");

    return { ok: true, data: txResult.data };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Unfreezes a `FROZEN` membership, restoring banked days from today (`todayPht + banked`).
 */
export async function unfreezeMembershipAction(
  memberId: string
): Promise<ActionResult<MemberListItemDTO>> {
  try {
    const admin = await requireAdmin();

    const parsedId = memberIdSchema.safeParse(memberId);
    if (!parsedId.success) {
      return validationError(parsedId.error);
    }

    const txResult = await db.transaction(async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(eq(members.id, parsedId.data))
        .for("update")
        .limit(1);

      if (!member) {
        return {
          error: { code: "NOT_FOUND" as const, message: "Member not found." },
        };
      }

      if (member.status !== "FROZEN") {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Membership is not frozen.",
          },
        };
      }

      const [frozenMembership] = await tx
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.memberId, member.id),
            eq(memberships.status, "FROZEN")
          )
        )
        .limit(1);

      if (!frozenMembership) {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Membership is not frozen.",
          },
        };
      }

      const todayPht = getManilaToday();
      const now = new Date();
      const banked = frozenMembership.frozenRemainingDays ?? 0;
      const newEndDate = addDaysToYmd(todayPht, banked);

      await tx
        .update(memberships)
        .set({
          status: "ACTIVE",
          endDate: newEndDate,
          frozenAt: null,
          frozenRemainingDays: null,
          updatedAt: now,
        })
        .where(eq(memberships.id, frozenMembership.id));

      await tx
        .update(members)
        .set({
          status: "ACTIVE",
          updatedAt: now,
        })
        .where(eq(members.id, member.id));

      await tx.insert(notifications).values({
        userId: member.userId,
        type: "RESUMED",
        title: "Membership Resumed",
        message: `Your membership was resumed on ${formatManilaDate(todayPht)}. Your ${banked} banked day${banked === 1 ? "" : "s"} extend validity through ${formatManilaDate(newEndDate)}.`,
        relatedMemberId: member.id,
        dedupKey: null,
      });

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "MEMBERSHIP_RESUMED",
        entityType: "MEMBERSHIP",
        entityId: frozenMembership.id,
        details: {
          memberId: member.id,
          gymId: member.gymId,
          resumedAt: todayPht,
          newEndDate,
          restoredDays: banked,
        },
      });

      const dto = await getMemberListItemById(tx, member.id);
      if (!dto) {
        throw new Error("Failed to hydrate resumed member.");
      }

      return { data: dto };
    });

    if ("error" in txResult && txResult.error) {
      return {
        ok: false,
        code: txResult.error.code,
        error: txResult.error.message,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${parsedId.data}`);
    revalidatePath("/admin/reports");
    revalidatePath("/member");

    return { ok: true, data: txResult.data };
  } catch (err) {
    return handleActionError(err);
  }
}
