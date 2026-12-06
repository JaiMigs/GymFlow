import { asc, desc } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { db } from "@/db";
import {
  attendanceLogs,
  auditLogs,
  gymSettings,
  members,
  memberships,
  notifications,
  payments,
  plans,
  users,
  walkInLogs,
} from "@/db/schema";
import { isAuthError, requireAdmin } from "@/lib/auth";
import { getManilaCompactTimestamp } from "@/lib/date";
import { writeAuditLog } from "@/lib/services/audit";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const admin = await requireAdmin();

    const format = request.nextUrl.searchParams.get("format") ?? "json";
    if (format !== "json") {
      return NextResponse.json(
        { error: "Unsupported export format. Only 'json' is supported." },
        { status: 400 }
      );
    }

    const exportedAt = new Date().toISOString();

    const data = await db.transaction(async (tx) => {
      const [
        settingsRows,
        planRows,
        safeUserRows,
        memberRows,
        membershipRows,
        attendanceRows,
        walkInRows,
        paymentRows,
        notificationRows,
        auditLogRows,
      ] = await Promise.all([
        tx.select().from(gymSettings).orderBy(asc(gymSettings.id)),
        tx.select().from(plans).orderBy(asc(plans.createdAt)),
        // Explicit safe projection: NEVER export password_hash
        tx
          .select({
            id: users.id,
            username: users.username,
            role: users.role,
            mustChangePassword: users.mustChangePassword,
            isActive: users.isActive,
            lastLoginAt: users.lastLoginAt,
            createdAt: users.createdAt,
            updatedAt: users.updatedAt,
          })
          .from(users)
          .orderBy(asc(users.createdAt)),
        tx.select().from(members).orderBy(asc(members.createdAt)),
        tx.select().from(memberships).orderBy(asc(memberships.createdAt)),
        tx
          .select()
          .from(attendanceLogs)
          .orderBy(desc(attendanceLogs.checkedInAt)),
        tx.select().from(walkInLogs).orderBy(desc(walkInLogs.visitedAt)),
        tx.select().from(payments).orderBy(desc(payments.paidAt)),
        tx.select().from(notifications).orderBy(desc(notifications.createdAt)),
        tx.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)),
      ]);

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "DATA_BACKUP_EXPORTED",
        entityType: "SYSTEM",
        entityId: null,
        details: {
          format: "json",
          exportedAt,
          counts: {
            gymSettings: settingsRows.length,
            plans: planRows.length,
            users: safeUserRows.length,
            members: memberRows.length,
            memberships: membershipRows.length,
            attendanceLogs: attendanceRows.length,
            walkInLogs: walkInRows.length,
            payments: paymentRows.length,
            notifications: notificationRows.length,
            auditLogs: auditLogRows.length,
          },
        },
      });

      return {
        exportedAt,
        exportedBy: admin.username,
        tables: {
          gym_settings: settingsRows,
          plans: planRows,
          users: safeUserRows,
          members: memberRows,
          memberships: membershipRows,
          attendance_logs: attendanceRows,
          walk_in_logs: walkInRows,
          payments: paymentRows,
          notifications: notificationRows,
          audit_logs: auditLogRows,
        },
      };
    });

    const filename = `gymflow-backup-${getManilaCompactTimestamp()}.json`;

    return new NextResponse(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json(
        { error: err.message },
        { status: err.httpStatus }
      );
    }
    console.error("[Backup Export Route Error]", err);
    return NextResponse.json(
      { error: "Failed to generate backup export." },
      { status: 500 }
    );
  }
}
