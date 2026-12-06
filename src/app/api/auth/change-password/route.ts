import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { db } from "@/db";
import { users } from "@/db/schema";
import {
  getSessionCookieOptions,
  isAuthError,
  hashPassword,
  requireSession,
  SESSION_COOKIE_NAME,
  signSessionToken,
  validatePasswordPolicy,
  verifyPassword,
} from "@/lib/auth";
import { writeAuditLog } from "@/lib/services/audit";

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

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await requireSession({ allowMustChange: true });

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const parsed = changePasswordSchema.safeParse(rawBody);
    if (!parsed.success) {
      const fieldErrors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) fieldErrors[key] = [];
        fieldErrors[key].push(issue.message);
      }
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Invalid password input.",
          fieldErrors,
        },
        { status: 400 }
      );
    }

    const { currentPassword, newPassword } = parsed.data;
    const policy = validatePasswordPolicy(newPassword);
    if (!policy.valid) {
      return NextResponse.json(
        {
          error: policy.error,
          fieldErrors: { newPassword: [policy.error] },
        },
        { status: 400 }
      );
    }

    if (currentPassword === newPassword) {
      return NextResponse.json(
        {
          error: "New password must be different from your current password.",
          fieldErrors: {
            newPassword: [
              "New password must be different from your current password.",
            ],
          },
        },
        { status: 400 }
      );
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
      return NextResponse.json(
        { error: "Account no longer exists." },
        { status: 401 }
      );
    }

    const matches = await verifyPassword(currentPassword, userRow.passwordHash);
    if (!matches) {
      return NextResponse.json(
        {
          error: "Current password is incorrect.",
          fieldErrors: { currentPassword: ["Current password is incorrect."] },
        },
        { status: 400 }
      );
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

    const token = await signSessionToken({
      sub: session.userId,
      username: session.username,
      role: session.role,
      memberId: session.memberId,
      gymId: session.gymId,
      mustChangePassword: false,
    });

    const redirectTo = session.role === "SUPER_ADMIN" ? "/admin" : "/member";
    const response = NextResponse.json({
      ok: true,
      redirectTo,
    });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      getSessionCookieOptions(session.role)
    );

    return response;
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json(
        { error: err.message },
        { status: err.httpStatus }
      );
    }
    console.error("[GymFlow Change Password Error]", err);
    return NextResponse.json(
      { error: "Unable to update password right now. Please try again." },
      { status: 500 }
    );
  }
}
