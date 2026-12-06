import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({
  db: {},
}));

vi.mock("@/db/schema", () => ({
  members: {},
  memberships: {},
  payments: {},
  plans: {},
  walkInLogs: {},
}));

vi.mock("@/lib/services/sync", () => ({
  ensureSettingsInitialized: vi.fn(),
}));

import { mapMemberToListItemDTO } from "../src/lib/services/member-queries";
import { isAllowedPhotoMimeType } from "../src/lib/storage";

const ROOT = process.cwd();

function readSrc(relPath: string): string {
  return readFileSync(path.join(ROOT, "src", relPath), "utf8");
}

function collectFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("GymFlow Business Rules & Security Invariants", () => {
  describe("Pure contractual membership status & expiring-soon logic", () => {
    const baseMember = {
      id: "11111111-1111-4111-8111-111111111111",
      userId: "22222222-2222-4222-8222-222222222222",
      gymId: "GYM-0001",
      fullName: "Juan Dela Cruz",
      contactNumber: "09171234567",
      dateOfBirth: "1995-05-15",
      gender: "MALE" as const,
      photoUrl: null,
      status: "ACTIVE" as const,
      createdAt: new Date("2026-11-01T00:00:00.000Z"),
      updatedAt: new Date("2026-11-01T00:00:00.000Z"),
    };

    const baseMembership = {
      id: "33333333-3333-4333-8333-333333333333",
      memberId: baseMember.id,
      planId: "44444444-4444-4444-8444-444444444444",
      planName: "Monthly Standard",
      startDate: "2026-11-10",
      endDate: "2026-12-10",
      status: "ACTIVE" as const,
      frozenAt: null,
      frozenRemainingDays: null,
      createdAt: new Date("2026-11-10T00:00:00.000Z"),
    };

    it("flags ACTIVE memberships within expiringSoonDays as isExpiringSoon=true", () => {
      const dto = mapMemberToListItemDTO(
        baseMember,
        baseMembership,
        5,
        "2026-12-07"
      );
      expect(dto.currentMembership?.daysRemaining).toBe(3);
      expect(dto.currentMembership?.isExpiringSoon).toBe(true);
    });

    it("marks memberships expiring today (0 days left) as active and expiringSoon", () => {
      const dto = mapMemberToListItemDTO(
        baseMember,
        baseMembership,
        5,
        "2026-12-10"
      );
      expect(dto.currentMembership?.daysRemaining).toBe(0);
      expect(dto.currentMembership?.isExpiringSoon).toBe(true);
    });

    it("does not flag ACTIVE memberships outside expiringSoonDays window", () => {
      const dto = mapMemberToListItemDTO(
        baseMember,
        baseMembership,
        5,
        "2026-12-01"
      );
      expect(dto.currentMembership?.daysRemaining).toBe(9);
      expect(dto.currentMembership?.isExpiringSoon).toBe(false);
    });

    it("uses banked frozenRemainingDays and suppresses isExpiringSoon when FROZEN", () => {
      const dto = mapMemberToListItemDTO(
        { ...baseMember, status: "FROZEN" },
        {
          ...baseMembership,
          status: "FROZEN",
          frozenAt: "2026-12-07",
          frozenRemainingDays: 12,
        },
        5,
        "2026-12-20"
      );
      expect(dto.currentMembership?.daysRemaining).toBe(12);
      expect(dto.currentMembership?.isExpiringSoon).toBe(false);
    });

    it("reports 0 daysRemaining and isExpiringSoon=false when EXPIRED or missing", () => {
      const expiredDto = mapMemberToListItemDTO(
        { ...baseMember, status: "EXPIRED" },
        { ...baseMembership, status: "EXPIRED", endDate: "2026-12-05" },
        5,
        "2026-12-07"
      );
      expect(expiredDto.currentMembership?.daysRemaining).toBe(0);
      expect(expiredDto.currentMembership?.isExpiringSoon).toBe(false);

      const noMembershipDto = mapMemberToListItemDTO(
        baseMember,
        null,
        5,
        "2026-12-07"
      );
      expect(noMembershipDto.currentMembership).toBeNull();
    });

    it("restricts photo MIME types to WebP, JPEG, and PNG", () => {
      expect(isAllowedPhotoMimeType("image/webp")).toBe(true);
      expect(isAllowedPhotoMimeType("image/jpeg")).toBe(true);
      expect(isAllowedPhotoMimeType("image/png")).toBe(true);
      expect(isAllowedPhotoMimeType("image/svg+xml")).toBe(false);
      expect(isAllowedPhotoMimeType("text/html")).toBe(false);
      expect(isAllowedPhotoMimeType("application/javascript")).toBe(false);
    });
  });

  describe("Source-level security & SRD invariants", () => {
    it("verifies /api/backup/export requires Super Admin and never selects or outputs passwordHash", () => {
      const source = readSrc("app/api/backup/export/route.ts");
      expect(source).toContain("await requireAdmin()");
      expect(source).not.toMatch(/users\.passwordHash/);
      expect(source).not.toMatch(/\.select\(\)\s*\.from\(users\)/);
      expect(source).toContain('"Cache-Control": "no-store"');
      expect(source).toContain("DATA_BACKUP_EXPORTED");
    });

    it("verifies /api/cron/daily-sync enforces CRON_SECRET with constant-time comparison", () => {
      const source = readSrc("app/api/cron/daily-sync/route.ts");
      expect(source).toContain("process.env.CRON_SECRET");
      expect(source).toContain("timingSafeEqual");
      expect(source).toContain("status: 401");
      expect(source).toContain("Bearer ");
    });

    it("verifies /api/upload/photo requires Super Admin and enforces 150 KB size limit", () => {
      const source = readSrc("app/api/upload/photo/route.ts");
      expect(source).toContain("await requireAdmin()");
      expect(source).toContain("MAX_PHOTO_UPLOAD_BYTES");
    });

    it("verifies middleware enforces HS256 JWT, role gates, and forced password change", () => {
      const source = readSrc("middleware.ts");
      expect(source).toContain('algorithms: ["HS256"]');
      expect(source).toContain("session.mustChangePassword");
      expect(source).toContain('"/change-password"');
      expect(source).toContain('session.role !== "SUPER_ADMIN"');
      expect(source).toContain('session.role !== "MEMBER"');
      expect(source).toContain('"/api/backup/export"');
      expect(source).toContain('"/api/upload/photo"');
    });

    it("verifies auth session cookies use httpOnly and DB re-verification", () => {
      const source = readSrc("lib/auth.ts");
      expect(source).toContain("httpOnly: true");
      expect(source).toContain('sameSite: "lax"');
      expect(source).toContain(".from(users)");
      expect(source).toContain(".from(members)");
      expect(source).toContain("MUST_CHANGE_PASSWORD");
    });

    it("verifies append-only invariants: payments, audit_logs, and members are never destructively deleted", () => {
      const actionFiles = collectFiles(path.join(ROOT, "src", "actions"));
      const apiFiles = collectFiles(path.join(ROOT, "src", "app", "api"));
      const serviceFiles = collectFiles(
        path.join(ROOT, "src", "lib", "services")
      );

      for (const filePath of [...actionFiles, ...apiFiles, ...serviceFiles]) {
        const content = readFileSync(filePath, "utf8");
        expect(content).not.toMatch(/\.delete\(\s*payments\s*\)/);
        expect(content).not.toMatch(/\.delete\(\s*auditLogs\s*\)/);
        expect(content).not.toMatch(/\.delete\(\s*members\s*\)/);
        expect(content).not.toMatch(/\.delete\(\s*memberships\s*\)/);
        expect(content).not.toMatch(/\.delete\(\s*attendanceLogs\s*\)/);
        expect(content).not.toMatch(/\.delete\(\s*walkInLogs\s*\)/);
      }
    });

    it("verifies all Server Actions enforce appropriate server-side RBAC (requireAdmin / requireMember / requireSession)", () => {
      const adminOnlyActionFiles = [
        "actions/audit.ts",
        "actions/checkin.ts",
        "actions/members.ts",
        "actions/memberships.ts",
        "actions/plans.ts",
        "actions/reports.ts",
        "actions/walkins.ts",
      ];

      for (const rel of adminOnlyActionFiles) {
        const src = readSrc(rel);
        const exportedActions = [
          ...src.matchAll(/export async function (\w+Action)\b/g),
        ].map((m) => m[1]);
        expect(exportedActions.length).toBeGreaterThan(0);

        // Split by exported function and verify each enforces requireAdmin()
        const blocks = src.split(/export async function /).slice(1);
        for (const block of blocks) {
          expect(block).toContain("requireAdmin()");
        }
      }

      const portalSrc = readSrc("actions/portal.ts");
      for (const block of portalSrc
        .split(/export async function /)
        .slice(1)) {
        expect(block).toContain("requireMember()");
      }

      const notifSrc = readSrc("actions/notifications.ts");
      for (const block of notifSrc
        .split(/export async function /)
        .slice(1)) {
        expect(block).toContain("requireSession()");
        expect(block).toContain("session.userId");
      }

      const paymentsSrc = readSrc("actions/payments.ts");
      expect(paymentsSrc).toContain("getPaymentsAction");
      expect(paymentsSrc).toContain("voidPaymentAction");
      expect(paymentsSrc).toContain("getReceiptByNumberAction");
      expect(paymentsSrc).toMatch(
        /getPaymentsAction[\s\S]*requireAdmin\(\)/
      );
      expect(paymentsSrc).toMatch(
        /voidPaymentAction[\s\S]*requireAdmin\(\)/
      );
      expect(paymentsSrc).toMatch(
        /getReceiptByNumberAction[\s\S]*requireSession\(\)[\s\S]*session\.role === "MEMBER" &&[\s\S]*receipt\.memberId !== session\.memberId/
      );

      const settingsSrc = readSrc("actions/settings.ts");
      expect(settingsSrc).toMatch(
        /getGymSettingsAction[\s\S]*requireAdmin\(\)/
      );
      expect(settingsSrc).toMatch(
        /updateGymSettingsAction[\s\S]*requireAdmin\(\)/
      );

      const authSrc = readSrc("actions/auth.ts");
      expect(authSrc).toContain("requireSession({ allowMustChange: true })");
      expect(authSrc).toContain("mustChangePassword: false");
    });

    it("verifies voided payments are excluded from dashboard and income report revenue totals", () => {
      const reportsSrc = readSrc("actions/reports.ts");
      // Both dashboard queries and income report aggregations filter by status === "PAID"
      expect(reportsSrc).toContain('eq(payments.status, "PAID")');
      expect(reportsSrc).toContain(
        'const paidWhere = and(rangeWhere, eq(payments.status, "PAID"))'
      );
      // Income report tracks voided count separately without adding to revenue
      expect(reportsSrc).toContain('eq(payments.status, "VOIDED")');
    });

    it("verifies DB schema enforces critical integrity constraints", () => {
      const schemaSrc = readSrc("db/schema.ts");
      expect(schemaSrc).toContain("payments_amount_positive_chk");
      expect(schemaSrc).toContain("payments_void_state_chk");
      expect(schemaSrc).toContain("memberships_one_live_per_member_uidx");
      expect(schemaSrc).toContain("memberships_frozen_state_chk");
      expect(schemaSrc).toContain("gym_settings_expiring_days_chk");
      expect(schemaSrc).toContain("gym_settings_cooldown_chk");
    });

    it("verifies CSV export neutralizes spreadsheet formula injection", () => {
      const exportSrc = readSrc("lib/client/export-utils.ts");
      expect(exportSrc).toContain("/^[=+\\-@\\t\\r]/");
    });
  });
});
