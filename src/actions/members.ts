"use server";

import { and, desc, eq, exists, gte, ilike, lte, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import {
  attendanceLogs,
  members,
  memberships,
  payments,
  plans,
  users,
} from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import {
  generateTemporaryPassword,
  hashPassword,
  requireAdmin,
} from "@/lib/auth";
import { addDaysToYmd, getManilaToday, isValidYmd } from "@/lib/date";
import { writeAuditLog } from "@/lib/services/audit";
import {
  getMemberListItemById,
  getReceiptDTOById,
  hydrateMemberListItems,
  mapPaymentsToReceiptDTOs,
} from "@/lib/services/member-queries";
import {
  generateNextGymId,
  generateNextReceiptNumber,
} from "@/lib/services/sequences";
import {
  ensureSettingsInitialized,
  syncExpiredMemberships,
} from "@/lib/services/sync";
import { deleteMemberPhoto } from "@/lib/storage";
import type {
  ActionResult,
  CheckInMethod,
  Gender,
  MemberListItemDTO,
  MemberStatus,
  ReceiptDTO,
} from "@/types/contracts";
import { GENDERS, MEMBER_STATUSES } from "@/types/database";

const DATA_IMAGE_URL_REGEX =
  /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/]+=*$/;

function isValidPastOrTodayYmd(ymd: string): boolean {
  return isValidYmd(ymd) && ymd <= getManilaToday();
}

function isValidPhotoUrl(val: string): boolean {
  if (DATA_IMAGE_URL_REGEX.test(val)) {
    return true;
  }
  if (val.startsWith("/") && !val.startsWith("//")) {
    return true;
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const photoUrlSchema = z
  .string()
  .max(200_000, "Photo data exceeds maximum allowed size.")
  .refine(isValidPhotoUrl, "Invalid photo URL format.")
  .nullable();

const registerMemberSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(120, "Full name must not exceed 120 characters."),
  contactNumber: z
    .string()
    .trim()
    .min(7, "Contact number must be at least 7 characters.")
    .max(30, "Contact number must not exceed 30 characters."),
  dateOfBirth: z
    .string()
    .trim()
    .refine(
      isValidPastOrTodayYmd,
      "Date of birth must be a valid YYYY-MM-DD date not in the future."
    ),
  gender: z.enum(GENDERS),
  planId: z.string().uuid("Please select a valid membership plan."),
  photoUrl: photoUrlSchema.optional().default(null),
});

const updateMemberSchema = z.object({
  memberId: z.string().uuid("Invalid member ID."),
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(120, "Full name must not exceed 120 characters."),
  contactNumber: z
    .string()
    .trim()
    .min(7, "Contact number must be at least 7 characters.")
    .max(30, "Contact number must not exceed 30 characters."),
  dateOfBirth: z
    .string()
    .trim()
    .refine(
      isValidPastOrTodayYmd,
      "Date of birth must be a valid YYYY-MM-DD date not in the future."
    ),
  gender: z.enum(GENDERS),
  photoUrl: photoUrlSchema.optional(),
});

const memberIdSchema = z.string().uuid("Invalid member ID.");

const getMembersFilterSchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    status: z
      .enum(["ALL", ...MEMBER_STATUSES, "EXPIRING_SOON"] as const)
      .optional(),
    page: z.number().int().min(1).optional(),
    pageSize: z.number().int().min(1).max(100).optional(),
  })
  .optional();

/**
 * Registers a new gym member with an auto-assigned `GYM-XXXX` ID, CSPRNG temporary
 * password, initial active membership, cash payment receipt, and audit log entry.
 */
export async function registerMemberAction(input: {
  fullName: string;
  contactNumber: string;
  dateOfBirth: string;
  gender: Gender;
  planId: string;
  photoUrl: string | null;
}): Promise<
  ActionResult<{
    member: MemberListItemDTO;
    temporaryPassword: string;
    receipt: ReceiptDTO;
  }>
> {
  try {
    const admin = await requireAdmin();

    const parsed = registerMemberSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { fullName, contactNumber, dateOfBirth, gender, planId, photoUrl } =
      parsed.data;

    const txResult = await db.transaction(async (tx) => {
      const settings = await ensureSettingsInitialized(tx);

      const [plan] = await tx
        .select()
        .from(plans)
        .where(eq(plans.id, planId))
        .limit(1);

      if (!plan) {
        return {
          errorResult: {
            ok: false as const,
            code: "NOT_FOUND" as const,
            error: "Selected membership plan was not found.",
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
          errorResult: {
            ok: false as const,
            code: "CONFLICT" as const,
            error: "Selected plan is not an active membership plan.",
          },
        };
      }

      const gymId = await generateNextGymId(tx);
      const temporaryPassword = generateTemporaryPassword(10);
      const passwordHash = await hashPassword(temporaryPassword);

      const [newUser] = await tx
        .insert(users)
        .values({
          username: gymId,
          passwordHash,
          role: "MEMBER",
          mustChangePassword: true,
          isActive: true,
        })
        .returning({ id: users.id });

      const [newMember] = await tx
        .insert(members)
        .values({
          userId: newUser.id,
          gymId,
          fullName,
          contactNumber,
          dateOfBirth,
          gender,
          photoUrl: photoUrl ?? null,
          status: "ACTIVE",
        })
        .returning({ id: members.id });

      const startDate = getManilaToday();
      const endDate = addDaysToYmd(startDate, plan.durationDays);

      const [newMembership] = await tx
        .insert(memberships)
        .values({
          memberId: newMember.id,
          planId: plan.id,
          startDate,
          endDate,
          status: "ACTIVE",
        })
        .returning({ id: memberships.id });

      const receiptNumber = await generateNextReceiptNumber(tx);

      const [newPayment] = await tx
        .insert(payments)
        .values({
          receiptNumber,
          paymentType: "MEMBERSHIP",
          memberId: newMember.id,
          membershipId: newMembership.id,
          walkInLogId: null,
          planNameSnapshot: plan.name,
          amount: plan.price,
          paymentMethod: "CASH",
          status: "PAID",
          recordedBy: admin.userId,
        })
        .returning({ id: payments.id });

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "MEMBER_CREATED",
        entityType: "MEMBER",
        entityId: newMember.id,
        details: {
          gymId,
          fullName,
          planId: plan.id,
          planName: plan.name,
          startDate,
          endDate,
          receiptNumber,
          amount: plan.price,
        },
      });

      const [memberDTO, receiptDTO] = await Promise.all([
        getMemberListItemById(tx, newMember.id, settings.expiringSoonDays),
        getReceiptDTOById(tx, newPayment.id),
      ]);

      if (!memberDTO || !receiptDTO) {
        throw new Error("Failed to hydrate newly created member or receipt.");
      }

      return {
        data: {
          member: memberDTO,
          temporaryPassword,
          receipt: receiptDTO,
        },
      };
    });

    if ("errorResult" in txResult && txResult.errorResult) {
      return txResult.errorResult;
    }

    revalidatePath("/admin");
    revalidatePath("/admin/members");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/reports");
    revalidatePath("/admin/audit-logs");

    return { ok: true, data: txResult.data! };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Updates a member's profile details and optionally replaces/clears their photo.
 */
export async function updateMemberAction(input: {
  memberId: string;
  fullName: string;
  contactNumber: string;
  dateOfBirth: string;
  gender: Gender;
  photoUrl?: string | null;
}): Promise<ActionResult<MemberListItemDTO>> {
  try {
    const admin = await requireAdmin();

    const parsed = updateMemberSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { memberId, fullName, contactNumber, dateOfBirth, gender, photoUrl } =
      parsed.data;

    let previousPhotoToDelete: string | null = null;

    const updatedMember = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(members)
        .where(eq(members.id, memberId))
        .for("update")
        .limit(1);

      if (!existing) {
        return null;
      }

      if (
        photoUrl !== undefined &&
        existing.photoUrl &&
        existing.photoUrl !== photoUrl
      ) {
        previousPhotoToDelete = existing.photoUrl;
      }

      await tx
        .update(members)
        .set({
          fullName,
          contactNumber,
          dateOfBirth,
          gender,
          ...(photoUrl !== undefined ? { photoUrl } : {}),
          updatedAt: new Date(),
        })
        .where(eq(members.id, memberId));

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "MEMBER_UPDATED",
        entityType: "MEMBER",
        entityId: existing.id,
        details: {
          gymId: existing.gymId,
          fullName,
          contactNumber,
          dateOfBirth,
          gender,
          photoChanged: photoUrl !== undefined && existing.photoUrl !== photoUrl,
        },
      });

      return getMemberListItemById(tx, existing.id);
    });

    if (!updatedMember) {
      return { ok: false, code: "NOT_FOUND", error: "Member not found." };
    }

    if (previousPhotoToDelete) {
      await deleteMemberPhoto(previousPhotoToDelete);
    }

    revalidatePath("/admin");
    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${memberId}`);
    revalidatePath("/member");

    return { ok: true, data: updatedMember };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Soft-archives a member (`INACTIVE`) and disables portal login while preserving history.
 */
export async function archiveMemberAction(
  memberId: string
): Promise<ActionResult<{ memberId: string; status: "INACTIVE" }>> {
  try {
    const admin = await requireAdmin();

    const parsedId = memberIdSchema.safeParse(memberId);
    if (!parsedId.success) {
      return validationError(parsedId.error);
    }

    const result = await db.transaction(async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(eq(members.id, parsedId.data))
        .for("update")
        .limit(1);

      if (!member) {
        return { error: { code: "NOT_FOUND" as const, message: "Member not found." } };
      }

      if (member.status === "INACTIVE") {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Member is already archived.",
          },
        };
      }

      const now = new Date();
      await tx
        .update(members)
        .set({ status: "INACTIVE", updatedAt: now })
        .where(eq(members.id, member.id));

      await tx
        .update(users)
        .set({ isActive: false, updatedAt: now })
        .where(eq(users.id, member.userId));

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "MEMBER_ARCHIVED",
        entityType: "MEMBER",
        entityId: member.id,
        details: {
          gymId: member.gymId,
          fullName: member.fullName,
          previousStatus: member.status,
        },
      });

      return { ok: true as const };
    });

    if ("error" in result && result.error) {
      return {
        ok: false,
        code: result.error.code,
        error: result.error.message,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${parsedId.data}`);
    revalidatePath("/admin/reports");

    return { ok: true, data: { memberId: parsedId.data, status: "INACTIVE" } };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Restores an archived (`INACTIVE`) member and re-evaluates their live membership state.
 */
export async function reactivateMemberAction(
  memberId: string
): Promise<ActionResult<MemberListItemDTO>> {
  try {
    const admin = await requireAdmin();

    const parsedId = memberIdSchema.safeParse(memberId);
    if (!parsedId.success) {
      return validationError(parsedId.error);
    }

    const result = await db.transaction(async (tx) => {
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

      if (member.status !== "INACTIVE") {
        return {
          error: {
            code: "CONFLICT" as const,
            message: "Member is not archived.",
          },
        };
      }

      const now = new Date();
      const todayPht = getManilaToday();

      await tx
        .update(users)
        .set({ isActive: true, updatedAt: now })
        .where(eq(users.id, member.userId));

      // Check live membership (ACTIVE or FROZEN) to derive accurate restored status
      const [liveMembership] = await tx
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.memberId, member.id),
            or(
              eq(memberships.status, "ACTIVE"),
              eq(memberships.status, "FROZEN")
            )
          )
        )
        .limit(1);

      let restoredStatus: MemberStatus = "EXPIRED";
      if (liveMembership) {
        if (liveMembership.status === "FROZEN") {
          restoredStatus = "FROZEN";
        } else if (liveMembership.endDate >= todayPht) {
          restoredStatus = "ACTIVE";
        } else {
          await tx
            .update(memberships)
            .set({ status: "EXPIRED", updatedAt: now })
            .where(eq(memberships.id, liveMembership.id));
          restoredStatus = "EXPIRED";
        }
      }

      await tx
        .update(members)
        .set({ status: restoredStatus, updatedAt: now })
        .where(eq(members.id, member.id));

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "MEMBER_REACTIVATED",
        entityType: "MEMBER",
        entityId: member.id,
        details: {
          gymId: member.gymId,
          fullName: member.fullName,
          restoredStatus,
        },
      });

      const dto = await getMemberListItemById(tx, member.id);
      if (!dto) {
        throw new Error("Failed to reload reactivated member.");
      }
      return { dto };
    });

    if ("error" in result && result.error) {
      return {
        ok: false,
        code: result.error.code,
        error: result.error.message,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/admin/members");
    revalidatePath(`/admin/members/${parsedId.data}`);
    revalidatePath("/admin/reports");

    return { ok: true, data: result.dto };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Generates a new CSPRNG temporary password for a member and forces password change
 * on their next login. Plaintext password is never stored in audit logs.
 */
export async function resetMemberPasswordAction(
  memberId: string
): Promise<ActionResult<{ gymId: string; temporaryPassword: string }>> {
  try {
    const admin = await requireAdmin();

    const parsedId = memberIdSchema.safeParse(memberId);
    if (!parsedId.success) {
      return validationError(parsedId.error);
    }

    const result = await db.transaction(async (tx) => {
      const [member] = await tx
        .select({
          id: members.id,
          userId: members.userId,
          gymId: members.gymId,
          status: members.status,
        })
        .from(members)
        .where(eq(members.id, parsedId.data))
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
            message: "Cannot reset password for an archived member.",
          },
        };
      }

      const temporaryPassword = generateTemporaryPassword(10);
      const passwordHash = await hashPassword(temporaryPassword);

      await tx
        .update(users)
        .set({
          passwordHash,
          mustChangePassword: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, member.userId));

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "PASSWORD_RESET",
        entityType: "MEMBER",
        entityId: member.id,
        details: {
          gymId: member.gymId,
          userId: member.userId,
        },
      });

      return {
        data: {
          gymId: member.gymId,
          temporaryPassword,
        },
      };
    });

    if ("error" in result && result.error) {
      return {
        ok: false,
        code: result.error.code,
        error: result.error.message,
      };
    }

    revalidatePath(`/admin/members/${parsedId.data}`);
    revalidatePath("/admin/audit-logs");

    return { ok: true, data: result.data };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Returns a paginated, searchable, status-filtered directory of members.
 */
export async function getMembersAction(filters?: {
  search?: string;
  status?: "ALL" | MemberStatus | "EXPIRING_SOON";
  page?: number;
  pageSize?: number;
}): Promise<ActionResult<{ items: MemberListItemDTO[]; total: number }>> {
  try {
    await requireAdmin();

    const parsed = getMembersFilterSchema.safeParse(filters);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    await syncExpiredMemberships(db);
    const settings = await ensureSettingsInitialized(db);

    const search = parsed.data?.search?.trim() ?? "";
    const status = parsed.data?.status ?? "ALL";
    const page = parsed.data?.page ?? 1;
    const pageSize = parsed.data?.pageSize ?? 25;
    const offset = (page - 1) * pageSize;

    const todayPht = getManilaToday();
    const cutoffYmd = addDaysToYmd(todayPht, settings.expiringSoonDays);

    const conditions = [];

    if (search.length > 0) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(members.fullName, pattern),
          ilike(members.gymId, pattern),
          ilike(members.contactNumber, pattern)
        )
      );
    }

    if (status === "EXPIRING_SOON") {
      conditions.push(eq(members.status, "ACTIVE"));
      conditions.push(
        exists(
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
        )
      );
    } else if (status !== "ALL") {
      conditions.push(eq(members.status, status));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRows, memberRows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(members)
        .where(whereClause),
      db
        .select()
        .from(members)
        .where(whereClause)
        .orderBy(desc(members.createdAt))
        .limit(pageSize)
        .offset(offset),
    ]);

    const items = await hydrateMemberListItems(
      db,
      memberRows,
      settings.expiringSoonDays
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
 * Fetches full profile, current membership, recent attendance, and cash payment receipts
 * for a specific member (Admin view).
 */
export async function getMemberByIdAction(memberId: string): Promise<
  ActionResult<{
    member: MemberListItemDTO;
    attendance: Array<{
      id: string;
      checkInMethod: CheckInMethod;
      checkedInAt: string;
    }>;
    payments: ReceiptDTO[];
  }>
> {
  try {
    await requireAdmin();

    const parsedId = memberIdSchema.safeParse(memberId);
    if (!parsedId.success) {
      return validationError(parsedId.error);
    }

    await syncExpiredMemberships(db, parsedId.data);

    const member = await getMemberListItemById(db, parsedId.data);
    if (!member) {
      return { ok: false, code: "NOT_FOUND", error: "Member not found." };
    }

    const [attendanceRows, paymentRows] = await Promise.all([
      db
        .select({
          id: attendanceLogs.id,
          checkInMethod: attendanceLogs.checkInMethod,
          checkedInAt: attendanceLogs.checkedInAt,
        })
        .from(attendanceLogs)
        .where(eq(attendanceLogs.memberId, member.id))
        .orderBy(desc(attendanceLogs.checkedInAt))
        .limit(50),
      db
        .select()
        .from(payments)
        .where(eq(payments.memberId, member.id))
        .orderBy(desc(payments.paidAt))
        .limit(50),
    ]);

    const mappedPayments = await mapPaymentsToReceiptDTOs(db, paymentRows);

    return {
      ok: true,
      data: {
        member,
        attendance: attendanceRows.map((row) => ({
          id: row.id,
          checkInMethod: row.checkInMethod,
          checkedInAt: row.checkedInAt.toISOString(),
        })),
        payments: mappedPayments,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}
