import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: vi.fn(),
    set: vi.fn(),
  })),
}));

vi.mock("@/db", () => ({
  db: {},
}));

vi.mock("@/db/schema", () => ({
  members: {},
  users: {},
}));

import {
  generateTemporaryPassword,
  getSessionCookieOptions,
  hashPassword,
  normalizeLoginIdentifier,
  signSessionToken,
  validatePasswordPolicy,
  verifyPassword,
  verifySessionToken,
} from "../src/lib/auth";
import {
  checkLoginRateLimit,
  getClientIp,
  recordFailedLogin,
  resetFailedLogin,
} from "../src/lib/rate-limit";

const TEST_SECRET = "gymflow-test-jwt-secret-minimum-32-bytes-long";

describe("Authentication & Security Controls", () => {
  const originalJwtSecret = process.env.JWT_SECRET;

  beforeEach(() => {
    process.env.JWT_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
    vi.restoreAllMocks();
  });

  describe("normalizeLoginIdentifier", () => {
    it("trims whitespace and uppercases GYM-* member IDs case-insensitively", () => {
      expect(normalizeLoginIdentifier("  gym-0001  ")).toBe("GYM-0001");
      expect(normalizeLoginIdentifier("Gym-0123")).toBe("GYM-0123");
      expect(normalizeLoginIdentifier("GYM-0042")).toBe("GYM-0042");
    });

    it("trims admin usernames without forcing uppercase", () => {
      expect(normalizeLoginIdentifier("  admin  ")).toBe("admin");
      expect(normalizeLoginIdentifier("SuperAdmin")).toBe("SuperAdmin");
    });
  });

  describe("validatePasswordPolicy", () => {
    it("rejects passwords shorter than 8 characters", () => {
      expect(validatePasswordPolicy("")).toEqual({
        valid: false,
        error: "Password must be at least 8 characters long.",
      });
      expect(validatePasswordPolicy("1234567")).toEqual({
        valid: false,
        error: "Password must be at least 8 characters long.",
      });
    });

    it("rejects passwords longer than 72 characters (bcrypt limit)", () => {
      const tooLong = "a".repeat(73);
      expect(validatePasswordPolicy(tooLong)).toEqual({
        valid: false,
        error: "Password must not exceed 72 characters.",
      });
    });

    it("accepts passwords between 8 and 72 characters", () => {
      expect(validatePasswordPolicy("a".repeat(8))).toEqual({ valid: true });
      expect(validatePasswordPolicy("a".repeat(72))).toEqual({ valid: true });
      expect(validatePasswordPolicy("StrongPass!2026")).toEqual({
        valid: true,
      });
    });
  });

  describe("generateTemporaryPassword", () => {
    const AMBIGUOUS_CHARS = /[0O1Il]/;

    it("generates default 10-character CSPRNG passwords with upper, lower, and digit and no ambiguous chars", () => {
      for (let i = 0; i < 100; i++) {
        const pw = generateTemporaryPassword();
        expect(pw).toHaveLength(10);
        expect(pw).toMatch(/^[A-Za-z0-9]+$/);
        expect(pw).not.toMatch(AMBIGUOUS_CHARS);
        expect(pw).toMatch(/[A-Z]/);
        expect(pw).toMatch(/[a-z]/);
        expect(pw).toMatch(/[0-9]/);
      }
    });

    it("enforces minimum length of 8 and respects custom length >= 8", () => {
      expect(generateTemporaryPassword(4)).toHaveLength(8);
      expect(generateTemporaryPassword(14)).toHaveLength(14);
    });

    it("produces distinct passwords across consecutive calls", () => {
      const samples = new Set(
        Array.from({ length: 30 }, () => generateTemporaryPassword())
      );
      expect(samples.size).toBe(30);
    });
  });

  describe("bcrypt password hashing & session cookie flags", () => {
    it("hashes and verifies passwords with bcrypt", async () => {
      const hash = await hashPassword("MySecret123!");
      expect(hash).toMatch(/^\$2[aby]\$10\$/);
      expect(await verifyPassword("MySecret123!", hash)).toBe(true);
      expect(await verifyPassword("WrongPassword", hash)).toBe(false);
    });

    it("sets httpOnly, sameSite=lax, and role-appropriate maxAge on session cookies", () => {
      const adminOpts = getSessionCookieOptions("SUPER_ADMIN");
      expect(adminOpts.httpOnly).toBe(true);
      expect(adminOpts.sameSite).toBe("lax");
      expect(adminOpts.path).toBe("/");
      expect(adminOpts.maxAge).toBe(86_400);

      const memberOpts = getSessionCookieOptions("MEMBER");
      expect(memberOpts.httpOnly).toBe(true);
      expect(memberOpts.sameSite).toBe("lax");
      expect(memberOpts.maxAge).toBe(604_800);
    });
  });

  describe("JWT signing, verification, expiration & tampering rejection", () => {
    const memberClaims = {
      sub: "11111111-1111-4111-8111-111111111111",
      username: "GYM-0001",
      role: "MEMBER" as const,
      memberId: "22222222-2222-4222-8222-222222222222",
      gymId: "GYM-0001",
      mustChangePassword: false,
    };

    it("signs and verifies valid HS256 session tokens", async () => {
      const token = await signSessionToken(memberClaims);
      const verified = await verifySessionToken(token);

      expect(verified).not.toBeNull();
      expect(verified?.sub).toBe(memberClaims.sub);
      expect(verified?.username).toBe("GYM-0001");
      expect(verified?.role).toBe("MEMBER");
      expect(verified?.memberId).toBe(memberClaims.memberId);
      expect(verified?.gymId).toBe("GYM-0001");
      expect(verified?.mustChangePassword).toBe(false);
      expect(verified!.exp - verified!.iat).toBe(604_800);
    });

    it("rejects tampered JWT payload or signature", async () => {
      const token = await signSessionToken(memberClaims);
      const [header, payload, sig] = token.split(".");

      // Tamper role from MEMBER to SUPER_ADMIN in payload without re-signing
      const decoded = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8")
      ) as Record<string, unknown>;
      decoded.role = "SUPER_ADMIN";
      const forgedPayload = Buffer.from(JSON.stringify(decoded)).toString(
        "base64url"
      );

      expect(
        await verifySessionToken(`${header}.${forgedPayload}.${sig}`)
      ).toBeNull();
      expect(
        await verifySessionToken(`${header}.${payload}.${sig.slice(0, -2)}aa`)
      ).toBeNull();
    });

    it("rejects tokens signed with a different secret or unsigned alg=none", async () => {
      const wrongSecret = new TextEncoder().encode(
        "different-secret-that-must-be-rejected-by-verifier"
      );
      const forgedToken = await new SignJWT({
        username: "admin",
        role: "SUPER_ADMIN",
        memberId: null,
        gymId: null,
        mustChangePassword: false,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject("admin-id")
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(wrongSecret);

      expect(await verifySessionToken(forgedToken)).toBeNull();

      const noneHeader = Buffer.from(
        JSON.stringify({ alg: "none", typ: "JWT" })
      ).toString("base64url");
      const nonePayload = Buffer.from(
        JSON.stringify({
          sub: "admin-id",
          username: "admin",
          role: "SUPER_ADMIN",
          memberId: null,
          gymId: null,
          mustChangePassword: false,
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        })
      ).toString("base64url");
      expect(await verifySessionToken(`${noneHeader}.${nonePayload}.`)).toBeNull();
      expect(await verifySessionToken("")).toBeNull();
      expect(await verifySessionToken("not-a-jwt")).toBeNull();
    });

    it("rejects expired tokens", async () => {
      const secretBytes = new TextEncoder().encode(TEST_SECRET);
      const nowSec = Math.floor(Date.now() / 1000);
      const expiredToken = await new SignJWT({
        username: "GYM-0001",
        role: "MEMBER",
        memberId: memberClaims.memberId,
        gymId: "GYM-0001",
        mustChangePassword: false,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(memberClaims.sub)
        .setIssuedAt(nowSec - 120)
        .setExpirationTime(nowSec - 60)
        .sign(secretBytes);

      expect(await verifySessionToken(expiredToken)).toBeNull();
    });

    it("rejects tokens with missing or invalid claim types and enforces JWT_SECRET length", async () => {
      const secretBytes = new TextEncoder().encode(TEST_SECRET);
      const badRoleToken = await new SignJWT({
        username: "rogue",
        role: "OWNER",
        memberId: null,
        gymId: null,
        mustChangePassword: false,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject("uid-1")
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(secretBytes);

      expect(await verifySessionToken(badRoleToken)).toBeNull();

      process.env.JWT_SECRET = "too-short";
      await expect(signSessionToken(memberClaims)).rejects.toThrow();
      expect(await verifySessionToken(badRoleToken)).toBeNull();
    });
  });

  describe("checkLoginRateLimit & IP extraction", () => {
    it("extracts client IP from x-forwarded-for or x-real-ip", () => {
      const h1 = new Headers({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" });
      expect(getClientIp(h1)).toBe("203.0.113.10");

      const h2 = new Headers({ "x-real-ip": "198.51.100.7" });
      expect(getClientIp(h2)).toBe("198.51.100.7");

      expect(getClientIp(new Headers())).toBe("unknown");
    });

    it("triggers ACCOUNT_LOCKOUT after 5 failed attempts in 15 minutes and resets on success", () => {
      const ip = "192.0.2.10";
      const id = "GYM-9001";
      const t0 = 1_700_000_000_000;

      for (let i = 0; i < 5; i++) {
        expect(checkLoginRateLimit(ip, id, t0 + i * 1_000)).toEqual({
          allowed: true,
        });
        recordFailedLogin(ip, id, t0 + i * 1_000);
      }

      const locked = checkLoginRateLimit(ip, id, t0 + 5_000);
      expect(locked.allowed).toBe(false);
      if (!locked.allowed) {
        expect(locked.reason).toBe("ACCOUNT_LOCKOUT");
        expect(locked.retryAfterSeconds).toBeGreaterThan(0);
        expect(locked.retryAfterSeconds).toBeLessThanOrEqual(900);
      }

      // Reset on successful login clears lockout immediately
      resetFailedLogin(ip, id);
      expect(checkLoginRateLimit(ip, id, t0 + 6_000)).toEqual({
        allowed: true,
      });
    });

    it("unblocks ACCOUNT_LOCKOUT once the 15-minute sliding window expires", () => {
      const ip = "192.0.2.11";
      const id = "GYM-9002";
      const t0 = 1_700_100_000_000;

      for (let i = 0; i < 5; i++) {
        recordFailedLogin(ip, id, t0 + i * 100);
      }

      const blocked = checkLoginRateLimit(ip, id, t0 + 10_000);
      expect(blocked.allowed).toBe(false);

      // 15 minutes + 500ms later: all 5 failures have slid out of window
      const afterWindow = checkLoginRateLimit(
        ip,
        id,
        t0 + 15 * 60_000 + 500
      );
      expect(afterWindow).toEqual({ allowed: true });
    });

    it("triggers IP_RATE_LIMIT after 20 requests/minute from the same IP and recovers after 60s", () => {
      const ip = "192.0.2.12";
      const t0 = 1_700_200_000_000;

      for (let i = 0; i < 20; i++) {
        const res = checkLoginRateLimit(ip, `GYM-${8000 + i}`, t0 + i * 100);
        expect(res).toEqual({ allowed: true });
      }

      const throttled = checkLoginRateLimit(ip, "GYM-8099", t0 + 3_000);
      expect(throttled.allowed).toBe(false);
      if (!throttled.allowed) {
        expect(throttled.reason).toBe("IP_RATE_LIMIT");
        expect(throttled.retryAfterSeconds).toBeGreaterThan(0);
        expect(throttled.retryAfterSeconds).toBeLessThanOrEqual(60);
      }

      // After 60 seconds + 1 ms, IP window resets
      expect(
        checkLoginRateLimit(ip, "GYM-8099", t0 + 60_001)
      ).toEqual({ allowed: true });
    });
  });
});
