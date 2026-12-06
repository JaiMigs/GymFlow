import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";

import { db } from "@/db";
import { members, users } from "@/db/schema";
import {
  SESSION_COOKIE_NAME,
  type SessionPayload,
  type SessionUserDTO,
  type UserRole,
} from "@/types/contracts";

export { SESSION_COOKIE_NAME };

const BCRYPT_ROUNDS = 10;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 72;
const MIN_JWT_SECRET_BYTES = 32;

const TEMP_PW_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const TEMP_PW_LOWER = "abcdefghijkmnopqrstuvwxyz";
const TEMP_PW_DIGITS = "23456789";
const TEMP_PW_ALL = TEMP_PW_UPPER + TEMP_PW_LOWER + TEMP_PW_DIGITS;

export type AuthErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "MUST_CHANGE_PASSWORD";

export class AuthError extends Error {
  public readonly code: AuthErrorCode;
  public readonly httpStatus: 401 | 403;

  constructor(code: AuthErrorCode, message: string, httpStatus: 401 | 403) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export function isAuthError(err: unknown): err is AuthError {
  return err instanceof AuthError;
}

function getJwtSecretBytes(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error(
      "JWT_SECRET environment variable is not set. Provide a random secret of at least 32 characters."
    );
  }
  const encoded = new TextEncoder().encode(secret);
  if (encoded.byteLength < MIN_JWT_SECRET_BYTES) {
    throw new Error(
      `JWT_SECRET must be at least ${MIN_JWT_SECRET_BYTES} bytes.`
    );
  }
  return encoded;
}

export function getSessionMaxAgeSeconds(role: UserRole): number {
  return role === "SUPER_ADMIN" ? 86_400 : 604_800; // 24h Admin, 7d Member
}

export function getSessionCookieOptions(role: UserRole) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: getSessionMaxAgeSeconds(role),
  };
}

/**
 * Signs an HS256 JWT containing gymflow session claims.
 */
export async function signSessionToken(
  claims: Omit<SessionPayload, "iat" | "exp">,
  maxAgeSeconds?: number
): Promise<string> {
  const ttl = maxAgeSeconds ?? getSessionMaxAgeSeconds(claims.role);
  const secret = getJwtSecretBytes();

  return new SignJWT({
    username: claims.username,
    role: claims.role,
    memberId: claims.memberId,
    gymId: claims.gymId,
    mustChangePassword: claims.mustChangePassword,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(secret);
}

/**
 * Verifies an HS256 JWT and validates expected session claims.
 */
export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  if (!token) {
    return null;
  }
  try {
    const secret = getJwtSecretBytes();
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

export async function setSessionCookie(user: SessionUserDTO): Promise<void> {
  const token = await signSessionToken({
    sub: user.userId,
    username: user.username,
    role: user.role,
    memberId: user.memberId,
    gymId: user.gymId,
    mustChangePassword: user.mustChangePassword,
  });

  const cookieStore = await cookies();
  cookieStore.set(
    SESSION_COOKIE_NAME,
    token,
    getSessionCookieOptions(user.role)
  );
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export function validatePasswordPolicy(
  password: string
): { valid: true } | { valid: false; error: string } {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`,
    };
  }
  return { valid: true };
}

/**
 * Generates a CSPRNG temporary password (default 10 chars) excluding ambiguous
 * characters (0/O/1/I/l), guaranteed to contain upper, lower, and digit.
 */
export function generateTemporaryPassword(length = 10): string {
  const safeLength = Math.max(8, length);
  const chars: string[] = [
    TEMP_PW_UPPER[randomInt(TEMP_PW_UPPER.length)],
    TEMP_PW_LOWER[randomInt(TEMP_PW_LOWER.length)],
    TEMP_PW_DIGITS[randomInt(TEMP_PW_DIGITS.length)],
  ];

  for (let i = chars.length; i < safeLength; i++) {
    chars.push(TEMP_PW_ALL[randomInt(TEMP_PW_ALL.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join("");
}

/**
 * Normalizes login identifiers: trims whitespace and uppercases GYM-* member IDs.
 */
export function normalizeLoginIdentifier(raw: string): string {
  const trimmed = raw.trim();
  if (/^gym-/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return trimmed;
}

/**
 * Defense-in-depth session verifier:
 * 1) Validates HS256 JWT from `gymflow_session` cookie.
 * 2) Re-queries PostgreSQL `users` (and `members` for MEMBER role) so revoked,
 *    archived, or reset accounts are immediately invalidated.
 */
export async function requireSession(opts?: {
  allowMustChange?: boolean;
}): Promise<SessionUserDTO> {
  const token = await getSessionCookie();
  if (!token) {
    throw new AuthError("UNAUTHENTICATED", "Authentication required.", 401);
  }

  const payload = await verifySessionToken(token);
  if (!payload) {
    throw new AuthError(
      "UNAUTHENTICATED",
      "Invalid or expired session.",
      401
    );
  }

  const [userRow] = await db
    .select({
      id: users.id,
      username: users.username,
      role: users.role,
      mustChangePassword: users.mustChangePassword,
      isActive: users.isActive,
    })
    .from(users)
    .where(eq(users.id, payload.sub))
    .limit(1);

  if (!userRow || !userRow.isActive) {
    throw new AuthError(
      "UNAUTHENTICATED",
      "Account is inactive or no longer exists.",
      401
    );
  }

  let memberId: string | null = null;
  let gymId: string | null = null;

  if (userRow.role === "MEMBER") {
    const [memberRow] = await db
      .select({
        id: members.id,
        gymId: members.gymId,
        status: members.status,
      })
      .from(members)
      .where(eq(members.userId, userRow.id))
      .limit(1);

    if (!memberRow || memberRow.status === "INACTIVE") {
      throw new AuthError(
        "FORBIDDEN",
        "Account inactive — please contact the front desk.",
        403
      );
    }

    memberId = memberRow.id;
    gymId = memberRow.gymId;
  }

  if (userRow.mustChangePassword && !opts?.allowMustChange) {
    throw new AuthError(
      "MUST_CHANGE_PASSWORD",
      "Password change required before accessing this resource.",
      403
    );
  }

  return {
    userId: userRow.id,
    username: userRow.username,
    role: userRow.role,
    memberId,
    gymId,
    mustChangePassword: userRow.mustChangePassword,
  };
}

/**
 * Requires an active SUPER_ADMIN session (and rejects mustChangePassword unless allowed).
 */
export async function requireAdmin(opts?: {
  allowMustChange?: boolean;
}): Promise<SessionUserDTO> {
  const session = await requireSession(opts);
  if (session.role !== "SUPER_ADMIN") {
    throw new AuthError(
      "FORBIDDEN",
      "Administrator privileges are required.",
      403
    );
  }
  return session;
}

/**
 * Requires an active MEMBER session with a valid linked member profile.
 */
export async function requireMember(opts?: {
  allowMustChange?: boolean;
}): Promise<SessionUserDTO & { memberId: string; gymId: string }> {
  const session = await requireSession(opts);
  if (session.role !== "MEMBER" || !session.memberId || !session.gymId) {
    throw new AuthError("FORBIDDEN", "Member privileges are required.", 403);
  }
  return {
    ...session,
    memberId: session.memberId,
    gymId: session.gymId,
  };
}

/**
 * Non-throwing helper that returns the verified live SessionUserDTO or null.
 */
export async function getVerifiedSession(): Promise<SessionUserDTO | null> {
  try {
    return await requireSession({ allowMustChange: true });
  } catch (err) {
    if (isAuthError(err)) {
      return null;
    }
    throw err;
  }
}
