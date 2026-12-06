import { and, eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { db } from "@/db";
import { members, users } from "@/db/schema";
import {
  getSessionCookieOptions,
  normalizeLoginIdentifier,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import {
  checkLoginRateLimit,
  getClientIp,
  recordFailedLogin,
  resetFailedLogin,
} from "@/lib/rate-limit";
import type { LoginResponseDTO, SessionUserDTO } from "@/types/contracts";

const loginBodySchema = z.object({
  identifier: z.string().trim().min(1, "Username or Gym ID is required.").max(120),
  password: z.string().min(1, "Password is required.").max(128),
});

export async function POST(request: NextRequest): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = loginBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid login credentials.",
      },
      { status: 400 }
    );
  }

  const normalizedIdentifier = normalizeLoginIdentifier(parsed.data.identifier);
  const password = parsed.data.password;
  const clientIp = getClientIp(request.headers);

  const rateLimit = checkLoginRateLimit(clientIp, normalizedIdentifier);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: rateLimit.error,
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
  }

  try {
    let [user] = await db
      .select({
        id: users.id,
        username: users.username,
        passwordHash: users.passwordHash,
        role: users.role,
        mustChangePassword: users.mustChangePassword,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.username, normalizedIdentifier))
      .limit(1);

    if (!user && !/^GYM-/i.test(normalizedIdentifier)) {
      [user] = await db
        .select({
          id: users.id,
          username: users.username,
          passwordHash: users.passwordHash,
          role: users.role,
          mustChangePassword: users.mustChangePassword,
          isActive: users.isActive,
        })
        .from(users)
        .where(
          and(
            eq(users.role, "SUPER_ADMIN"),
            sql`lower(${users.username}) = lower(${normalizedIdentifier})`
          )
        )
        .limit(1);
    }

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      recordFailedLogin(clientIp, normalizedIdentifier);
      return NextResponse.json(
        { error: "Invalid username or password" },
        { status: 401 }
      );
    }

    let memberId: string | null = null;
    let gymId: string | null = null;

    if (user.role === "MEMBER") {
      const [memberRow] = await db
        .select({
          id: members.id,
          gymId: members.gymId,
          status: members.status,
        })
        .from(members)
        .where(eq(members.userId, user.id))
        .limit(1);

      if (!user.isActive || !memberRow || memberRow.status === "INACTIVE") {
        return NextResponse.json(
          { error: "Account inactive — please contact the front desk" },
          { status: 403 }
        );
      }

      memberId = memberRow.id;
      gymId = memberRow.gymId;
    } else if (!user.isActive) {
      return NextResponse.json(
        { error: "Account inactive — please contact system administrator" },
        { status: 403 }
      );
    }

    resetFailedLogin(clientIp, normalizedIdentifier);

    const now = new Date();
    await db
      .update(users)
      .set({ lastLoginAt: now, updatedAt: now })
      .where(eq(users.id, user.id));

    const sessionUser: SessionUserDTO = {
      userId: user.id,
      username: user.username,
      role: user.role,
      memberId,
      gymId,
      mustChangePassword: user.mustChangePassword,
    };

    const token = await signSessionToken({
      sub: sessionUser.userId,
      username: sessionUser.username,
      role: sessionUser.role,
      memberId: sessionUser.memberId,
      gymId: sessionUser.gymId,
      mustChangePassword: sessionUser.mustChangePassword,
    });

    const redirectTo: LoginResponseDTO["redirectTo"] = user.mustChangePassword
      ? "/change-password"
      : user.role === "SUPER_ADMIN"
        ? "/admin"
        : "/member";

    const responseBody: LoginResponseDTO = {
      ok: true,
      redirectTo,
      user: sessionUser,
    };

    const response = NextResponse.json(responseBody, { status: 200 });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      getSessionCookieOptions(user.role)
    );
    return response;
  } catch (err) {
    console.error("[Login Route Error]", err);
    return NextResponse.json(
      { error: "Unable to complete login at this time." },
      { status: 500 }
    );
  }
}
