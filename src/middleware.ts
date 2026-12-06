import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

import {
  SESSION_COOKIE_NAME,
  type SessionPayload,
} from "@/types/contracts";

const PUBLIC_API_ROUTES = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/cron/daily-sync",
  "/api/health",
]);

const ADMIN_API_PREFIXES = ["/api/upload/photo", "/api/backup/export"];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function getEdgeJwtSecret(): Uint8Array | null {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return null;
  }
  const encoded = new TextEncoder().encode(secret);
  return encoded.byteLength >= 32 ? encoded : null;
}

async function readEdgeSession(
  token: string | undefined
): Promise<SessionPayload | null> {
  if (!token) {
    return null;
  }
  const secret = getEdgeJwtSecret();
  if (!secret) {
    return null;
  }

  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
    });

    if (
      typeof payload.sub !== "string" ||
      typeof payload.username !== "string" ||
      (payload.role !== "SUPER_ADMIN" && payload.role !== "MEMBER") ||
      typeof payload.mustChangePassword !== "boolean" ||
      (payload.memberId !== null && typeof payload.memberId !== "string") ||
      (payload.gymId !== null && typeof payload.gymId !== "string") ||
      typeof payload.iat !== "number" ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      username: payload.username,
      role: payload.role,
      memberId: payload.memberId,
      gymId: payload.gymId,
      mustChangePassword: payload.mustChangePassword,
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  if (PUBLIC_API_ROUTES.has(pathname)) {
    return NextResponse.next();
  }

  const rawCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await readEdgeSession(rawCookie);

  // 1. Protected API routes
  if (matchesPrefix(pathname, "/api")) {
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      );
    }

    if (session.mustChangePassword) {
      if (matchesPrefix(pathname, "/api/auth/change-password")) {
        return NextResponse.next();
      }
      return NextResponse.json(
        { error: "Password change required before accessing this endpoint" },
        { status: 403 }
      );
    }

    if (
      ADMIN_API_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix)) &&
      session.role !== "SUPER_ADMIN"
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.next();
  }

  // 2. Unauthenticated page requests
  if (!session) {
    if (matchesPrefix(pathname, "/login")) {
      return NextResponse.next();
    }

    const loginUrl = new URL("/login", request.url);
    const response = NextResponse.redirect(loginUrl);
    if (rawCookie) {
      response.cookies.delete(SESSION_COOKIE_NAME);
    }
    return response;
  }

  // 3. Forced first-login / admin-reset password change enforcement
  if (session.mustChangePassword) {
    if (
      matchesPrefix(pathname, "/change-password") ||
      matchesPrefix(pathname, "/login")
    ) {
      return NextResponse.next();
    }
    return NextResponse.redirect(new URL("/change-password", request.url));
  }

  // 4. Authenticated active sessions: role-based path gating
  const homePath = session.role === "SUPER_ADMIN" ? "/admin" : "/member";

  if (
    pathname === "/" ||
    matchesPrefix(pathname, "/login") ||
    matchesPrefix(pathname, "/change-password")
  ) {
    return NextResponse.redirect(new URL(homePath, request.url));
  }

  if (matchesPrefix(pathname, "/admin") && session.role !== "SUPER_ADMIN") {
    return NextResponse.redirect(new URL("/member", request.url));
  }

  if (matchesPrefix(pathname, "/member") && session.role !== "MEMBER") {
    return NextResponse.redirect(new URL("/admin", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
