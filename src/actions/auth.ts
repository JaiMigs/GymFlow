"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { users } from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import {
  getVerifiedSession,
  hashPassword,
  requireSession,
  setSessionCookie,
  validatePasswordPolicy,
  verifyPassword,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/services/audit";
import type { ActionResult, SessionUserDTO } from "@/types/contracts";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters long.")
      .max(72, "New password must not exceed 72 characters."),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

/**
 * Updates the signed-in user's password, clears `must_change_password`,
 * refreshes the session cookie, and writes a `PASSWORD_CHANGED` audit entry.
 */
export async function changePasswordAction(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<ActionResult<{ redirectTo: string }>> {
  try {
    const session = await requireSession({ allowMustChange: true });

    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { currentPassword, newPassword } = parsed.data;
    const policy = validatePasswordPolicy(newPassword);
    if (!policy.valid) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: policy.error,
        fieldErrors: { newPassword: [policy.error] },
      };
    }

    if (currentPassword === newPassword) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "New password must be different from your current password.",
        fieldErrors: {
          newPassword: [
            "New password must be different from your current password.",
          ],
        },
      };
    }

    const [userRow] = await db
      .select({
        id: users.id,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!userRow) {
      return {
        ok: false,
        code: "UNAUTHENTICATED",
        error: "Account no longer exists.",
      };
    }

    const matches = await verifyPassword(currentPassword, userRow.passwordHash);
    if (!matches) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Current password is incorrect.",
        fieldErrors: { currentPassword: ["Current password is incorrect."] },
      };
    }

    const newPasswordHash = await hashPassword(newPassword);
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          passwordHash: newPasswordHash,
          mustChangePassword: false,
          updatedAt: now,
        })
        .where(eq(users.id, session.userId));

      await writeAuditLog(tx, {
        actorUserId: session.userId,
        action: "PASSWORD_CHANGED",
        entityType: "USER",
        entityId: session.userId,
        details: {
          role: session.role,
          clearedForcedChange: session.mustChangePassword,
        },
      });
    });

    await setSessionCookie({
      ...session,
      mustChangePassword: false,
    });

    const redirectTo = session.role === "SUPER_ADMIN" ? "/admin" : "/member";
    revalidatePath("/");
    revalidatePath(redirectTo);

    return { ok: true, data: { redirectTo } };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Returns the currently authenticated verified user or `null` if unauthenticated.
 */
export async function getSessionUserAction(): Promise<
  ActionResult<SessionUserDTO | null>
> {
  try {
    const session = await getVerifiedSession();
    return { ok: true, data: session };
  } catch (err) {
    return handleActionError(err);
  }
}
