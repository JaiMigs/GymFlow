"use server";

import { and, desc, eq, gte, ilike, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { attendanceLogs, members } from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { normalizeLoginIdentifier, requireAdmin } from "@/lib/auth";
import {
  getMemberListItemById,
  hydrateMemberListItems,
} from "@/lib/services/member-queries";
import {
  ensureSettingsInitialized,
  syncExpiredMemberships,
} from "@/lib/services/sync";
import type {
  ActionResult,
  CheckInMethod,
  CheckInResultDTO,
  MemberListItemDTO,
} from "@/types/contracts";
import { CHECK_IN_METHODS } from "@/types/database";

const performCheckInSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Enter or scan a valid Gym ID.")
    .max(100, "Identifier is too long."),
  method: z.enum(CHECK_IN_METHODS),
});

const uuidSchema = z.string().uuid();

/**
 * Searches members by Gym ID, full name, or contact number for front-desk manual check-in.
 */
export async function lookupMemberForCheckInAction(
  query: string
): Promise<ActionResult<MemberListItemDTO[]>> {
  try {
    await requireAdmin();

    const trimmed = query.trim();
    if (!trimmed) {
      return { ok: true, data: [] };
    }

    await syncExpiredMemberships(db);
    const normalized = normalizeLoginIdentifier(trimmed);
    const pattern = `%${normalized}%`;
    const rawPattern = `%${trimmed}%`;

    const matchedMembers = await db
      .select()
      .from(members)
      .where(
        or(
          ilike(members.gymId, pattern),
          ilike(members.fullName, rawPattern),
          ilike(members.contactNumber, rawPattern)
        )
      )
      .orderBy(desc(members.createdAt))
      .limit(15);

    const items = await hydrateMemberListItems(db, matchedMembers);
    return { ok: true, data: items };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Performs a real-time member check-in (QR or MANUAL) enforcing automatic expiration sync,
 * status gating (`EXPIRED`/`FROZEN`/`INACTIVE` blocked), and duplicate check-in cooldown.
 */
export async function performCheckInAction(input: {
  identifier: string;
  method: CheckInMethod;
}): Promise<ActionResult<CheckInResultDTO>> {
  try {
    const admin = await requireAdmin();

    const parsed = performCheckInSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { identifier, method } = parsed.data;
    const isUuid = uuidSchema.safeParse(identifier).success;
    const normalizedGymId = normalizeLoginIdentifier(identifier);

    const txResult = await db.transaction(async (tx) => {
      const [foundMember] = await tx
        .select({ id: members.id })
        .from(members)
        .where(
          isUuid
            ? eq(members.id, identifier)
            : eq(members.gymId, normalizedGymId)
        )
        .for("update")
        .limit(1);

      if (!foundMember) {
        return {
          error: {
            code: "NOT_FOUND" as const,
            message: "No member found matching that Gym ID or QR code.",
          },
        };
      }

      await syncExpiredMemberships(tx, foundMember.id);

      const settings = await ensureSettingsInitialized(tx);
      const memberDTO = await getMemberListItemById(
        tx,
        foundMember.id,
        settings.expiringSoonDays
      );

      if (!memberDTO) {
        return {
          error: {
            code: "NOT_FOUND" as const,
            message: "Member profile could not be loaded.",
          },
        };
      }

      if (memberDTO.status !== "ACTIVE") {
        return {
          result: {
            outcome: "BLOCKED" as const,
            reason: memberDTO.status,
            member: memberDTO,
          },
        };
      }

      const cooldownMinutes = settings.checkinCooldownMinutes;
      const cutoff = new Date(Date.now() - cooldownMinutes * 60_000);

      const [priorLog] = await tx
        .select({
          id: attendanceLogs.id,
          checkedInAt: attendanceLogs.checkedInAt,
        })
        .from(attendanceLogs)
        .where(
          and(
            eq(attendanceLogs.memberId, memberDTO.id),
            gte(attendanceLogs.checkedInAt, cutoff)
          )
        )
        .orderBy(desc(attendanceLogs.checkedInAt))
        .limit(1);

      if (priorLog) {
        return {
          result: {
            outcome: "COOLDOWN" as const,
            priorCheckedInAt: priorLog.checkedInAt.toISOString(),
            cooldownMinutes,
            member: memberDTO,
          },
        };
      }

      const [inserted] = await tx
        .insert(attendanceLogs)
        .values({
          memberId: memberDTO.id,
          checkInMethod: method,
          recordedBy: admin.userId,
        })
        .returning({
          id: attendanceLogs.id,
          checkedInAt: attendanceLogs.checkedInAt,
        });

      return {
        result: {
          outcome: "ALLOWED" as const,
          attendanceId: inserted.id,
          checkedInAt: inserted.checkedInAt.toISOString(),
          method,
          member: memberDTO,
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

    if (txResult.result.outcome === "ALLOWED") {
      revalidatePath("/admin");
      revalidatePath("/admin/check-in");
      revalidatePath("/admin/reports");
      revalidatePath(`/admin/members/${txResult.result.member.id}`);
    }

    return { ok: true, data: txResult.result };
  } catch (err) {
    return handleActionError(err);
  }
}
