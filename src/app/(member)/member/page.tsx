import Link from "next/link";
import { AlertTriangle, Bell, Calendar, Clock, Snowflake } from "lucide-react";

import { getMemberPortalHomeAction } from "@/actions/portal";
import { QrCodeCard } from "@/components/shared/qr-code-card";
import {
  resolveMemberDisplayStatus,
  StatusBadge,
} from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatManilaDate, formatManilaDateTime } from "@/lib/date";

export default async function MemberHomePage() {
  const res = await getMemberPortalHomeAction();

  if (!res.ok) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-red-700">
          {res.error}
        </CardContent>
      </Card>
    );
  }

  const { member, recentNotifications, gymSettings } = res.data;
  const displayStatus = resolveMemberDisplayStatus(member);
  const membership = member.currentMembership;

  return (
    <div className="space-y-4">
      {member.status === "EXPIRED" && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-red-900 print:hidden"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div className="text-sm">
            <p className="font-bold">Membership Expired</p>
            <p className="mt-0.5 text-red-800">
              {membership
                ? `Your membership expired on ${formatManilaDate(membership.endDate)}. `
                : "Your membership is currently expired. "}
              Please visit the front desk to renew and check in.
            </p>
          </div>
        </div>
      )}

      {displayStatus === "EXPIRING_SOON" && membership && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 print:hidden"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="text-sm">
            <p className="font-bold">
              Expiring in {membership.daysRemaining}{" "}
              {membership.daysRemaining === 1 ? "day" : "days"}
            </p>
            <p className="mt-0.5 text-amber-800">
              Valid until {formatManilaDate(membership.endDate)}. Renew early at
              the front desk to extend from your current expiry date.
            </p>
          </div>
        </div>
      )}

      {member.status === "FROZEN" && membership && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 print:hidden"
        >
          <Snowflake className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="text-sm">
            <p className="font-bold">Membership Frozen</p>
            <p className="mt-0.5 text-amber-800">
              You have{" "}
              <span className="font-semibold tabular-nums">
                {membership.frozenRemainingDays ?? membership.daysRemaining} days
              </span>{" "}
              banked. Visit the front desk when you are ready to resume.
            </p>
          </div>
        </div>
      )}

      {/* Hero Digital Gym ID + QR Code */}
      <QrCodeCard
        gymId={member.gymId}
        fullName={member.fullName}
        photoUrl={member.photoUrl}
        status={displayStatus}
        gymName={gymSettings.gymName}
        planName={membership?.planName}
        qrSize={200}
      />

      {/* Membership Status Card */}
      <Card className="print:hidden">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Calendar className="h-4 w-4 text-emerald-600" />
            Membership Status
          </CardTitle>
          <StatusBadge status={displayStatus} />
        </CardHeader>
        <CardContent className="space-y-4">
          {membership ? (
            <>
              <div className="flex items-baseline justify-between rounded-lg bg-slate-50 px-4 py-3 border border-slate-200">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Current Plan
                  </p>
                  <p className="text-base font-bold text-slate-900">
                    {membership.planName}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {member.status === "FROZEN" ? "Banked Days" : "Remaining"}
                  </p>
                  <p className="text-2xl font-extrabold tabular-nums text-emerald-700">
                    {member.status === "FROZEN"
                      ? (membership.frozenRemainingDays ?? membership.daysRemaining)
                      : membership.daysRemaining}{" "}
                    <span className="text-sm font-semibold text-slate-600">
                      {((member.status === "FROZEN"
                        ? (membership.frozenRemainingDays ?? membership.daysRemaining)
                        : membership.daysRemaining) === 1
                        ? "day"
                        : "days")}
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs font-medium text-slate-500">Start Date</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-slate-900">
                    {formatManilaDate(membership.startDate)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-xs font-medium text-slate-500">
                    {member.status === "FROZEN" ? "Frozen On" : "Expiration Date"}
                  </p>
                  <p className="mt-0.5 font-semibold tabular-nums text-slate-900">
                    {member.status === "FROZEN" && membership.frozenAt
                      ? formatManilaDate(membership.frozenAt)
                      : formatManilaDate(membership.endDate)}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-600">
              No active membership record found. Contact the front desk to enroll.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Recent Notifications Preview */}
      <Card className="print:hidden">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-4 w-4 text-slate-600" />
            Recent Alerts
          </CardTitle>
          <Link
            href="/member/notifications"
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            View All
          </Link>
        </CardHeader>
        <CardContent>
          {recentNotifications.length === 0 ? (
            <p className="text-sm text-slate-500">No notifications yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentNotifications.slice(0, 3).map((item) => (
                <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {!item.isRead && (
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-600" />
                      )}
                      {item.title}
                    </p>
                    <span className="shrink-0 text-[11px] text-slate-500 tabular-nums">
                      {formatManilaDateTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{item.message}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
