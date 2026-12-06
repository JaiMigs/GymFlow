"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Banknote,
  CalendarClock,
  QrCode,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";

import { RenewMembershipModal } from "@/components/admin/member-lifecycle-modals";
import { QuickWalkInModal } from "@/components/admin/quick-walkin-modal";
import { RegisterMemberModal } from "@/components/admin/register-member-modal";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { ReceiptModal } from "@/components/shared/receipt-modal";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatManilaDate, formatManilaDateTime, formatPhp } from "@/lib/date";
import type {
  AdminDashboardDTO,
  MemberListItemDTO,
  PlanDTO,
  ReceiptDTO,
} from "@/types/contracts";

export interface AdminDashboardViewProps {
  dashboard: AdminDashboardDTO | null;
  expiringMembers: MemberListItemDTO[];
  walkInPlans: PlanDTO[];
  membershipPlans: PlanDTO[];
  errorMessage?: string | null;
}

export function AdminDashboardView({
  dashboard,
  expiringMembers,
  walkInPlans,
  membershipPlans,
  errorMessage,
}: AdminDashboardViewProps) {
  const router = useRouter();
  const [walkInOpen, setWalkInOpen] = React.useState(false);
  const [registerOpen, setRegisterOpen] = React.useState(false);
  const [renewMember, setRenewMember] =
    React.useState<MemberListItemDTO | null>(null);
  const [receiptToShow, setReceiptToShow] = React.useState<ReceiptDTO | null>(
    null
  );

  if (errorMessage || !dashboard) {
    return (
      <Card className="border-red-200 bg-red-50">
        <CardContent className="p-6 flex items-start gap-3 text-red-900">
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
          <div className="space-y-2">
            <h1 className="text-lg font-bold">Dashboard Unavailable</h1>
            <p className="text-sm text-red-800">
              {errorMessage ?? "Unable to load dashboard metrics right now."}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => router.refresh()}
            >
              Retry
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const statusLinks = [
    {
      label: "Active",
      count: dashboard.counts.active,
      href: "/admin/members?status=ACTIVE",
      tone: "text-emerald-700 bg-emerald-50 border-emerald-200 hover:bg-emerald-100/70",
    },
    {
      label: "Expiring Soon",
      count: dashboard.counts.expiringSoon,
      href: "/admin/members?status=EXPIRING_SOON",
      tone: "text-amber-800 bg-amber-50 border-amber-200 hover:bg-amber-100/70",
    },
    {
      label: "Expired",
      count: dashboard.counts.expired,
      href: "/admin/members?status=EXPIRED",
      tone: "text-red-700 bg-red-50 border-red-200 hover:bg-red-100/70",
    },
    {
      label: "Frozen",
      count: dashboard.counts.frozen,
      href: "/admin/members?status=FROZEN",
      tone: "text-amber-900 bg-amber-50/70 border-amber-200 hover:bg-amber-100/70",
    },
    {
      label: "Inactive",
      count: dashboard.counts.inactive,
      href: "/admin/members?status=INACTIVE",
      tone: "text-slate-700 bg-slate-100 border-slate-200 hover:bg-slate-200/70",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Executive Dashboard
          </h1>
          <p className="text-sm text-slate-600 tabular-nums mt-0.5">
            {formatManilaDate(dashboard.todayPht)} (Asia/Manila PHT)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => setWalkInOpen(true)}
          >
            <UserPlus className="h-4 w-4 text-emerald-600" />
            <span>+ Log Walk-In</span>
          </Button>
          <Link
            href="/admin/check-in"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
          >
            <QrCode className="h-4 w-4" />
            <span>QR Check-In Station</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <Card>
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Today&rsquo;s Check-Ins
              </span>
              <Activity className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-slate-900">
              {dashboard.todayCheckInsTotal}
            </p>
            <p className="mt-1.5 text-xs font-medium text-slate-600 tabular-nums">
              {dashboard.todayMemberCheckIns} Members &middot;{" "}
              {dashboard.todayWalkInCheckIns} Walk-Ins
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Today&rsquo;s Cash
              </span>
              <Banknote className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-slate-900">
              {formatPhp(dashboard.todayCashRevenue)}
            </p>
            <p className="mt-1.5 text-xs font-medium text-emerald-700">
              Cash Verified (Excludes Voided)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Month Cash Revenue
              </span>
              <TrendingUp className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-slate-900">
              {formatPhp(dashboard.monthCashRevenue)}
            </p>
            <p className="mt-1.5 text-xs font-medium text-slate-600">
              Month-to-date PHT (Paid only)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Expiring Soon
              </span>
              <CalendarClock className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-amber-700">
              {dashboard.counts.expiringSoon}
            </p>
            <p className="mt-1.5 text-xs font-medium text-slate-600 tabular-nums">
              Within &le; {dashboard.expiringSoonDays} days
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Member Status Summary Strip */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Users className="h-4 w-4 text-slate-500" />
              <span>Member Summary</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {statusLinks.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${item.tone}`}
                >
                  <span>{item.label}:</span>
                  <span className="font-extrabold tabular-nums">
                    {item.count}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Quick Actions Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          href="/admin/check-in"
          className="flex min-h-[56px] items-center justify-between rounded-xl border border-emerald-600 bg-emerald-600 px-4 py-3 text-white shadow-xs hover:bg-emerald-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
        >
          <span className="flex items-center gap-3 font-semibold text-sm">
            <QrCode className="h-5 w-5" />
            <span>Scan QR / Check-In</span>
          </span>
          <ArrowRight className="h-4 w-4" />
        </Link>

        <button
          type="button"
          onClick={() => setWalkInOpen(true)}
          className="flex min-h-[56px] items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 shadow-xs hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
        >
          <span className="flex items-center gap-3 font-semibold text-sm">
            <UserPlus className="h-5 w-5 text-emerald-600" />
            <span>Quick Walk-In (&#8369;50 / &#8369;55)</span>
          </span>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={() => setRegisterOpen(true)}
          className="flex min-h-[56px] items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 shadow-xs hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
        >
          <span className="flex items-center gap-3 font-semibold text-sm">
            <Users className="h-5 w-5 text-slate-700" />
            <span>+ Register New Member</span>
          </span>
          <ArrowRight className="h-4 w-4 text-slate-400" />
        </button>
      </div>

      {/* Two-Column Activity & Expiring Soon */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Check-Ins Today */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle>Recent Check-Ins</CardTitle>
              <CardDescription>
                Latest member scans &amp; walk-in entries (PHT)
              </CardDescription>
            </div>
            <Link
              href="/admin/check-in"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              Open Station &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {dashboard.recentCheckIns.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                No check-ins or walk-ins recorded yet.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {dashboard.recentCheckIns.map((item) => (
                  <li
                    key={`${item.type}-${item.id}`}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {item.label}
                      </p>
                      <p className="truncate text-xs text-slate-500 font-mono">
                        {item.subLabel}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <Badge
                        variant={
                          item.method === "WALK_IN"
                            ? "amber"
                            : item.method === "QR"
                              ? "emerald"
                              : "slate"
                        }
                      >
                        {item.method === "WALK_IN" ? "WALK-IN" : item.method}
                      </Badge>
                      <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatManilaDateTime(item.occurredAt)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Expiring Soon List */}
        <Card className="lg:col-span-5">
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div>
              <CardTitle>Expiring Soon</CardTitle>
              <CardDescription>
                Active plans ending within {dashboard.expiringSoonDays} days
              </CardDescription>
            </div>
            <Link
              href="/admin/members?status=EXPIRING_SOON"
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              View All &rarr;
            </Link>
          </CardHeader>
          <CardContent>
            {expiringMembers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                No memberships expiring within {dashboard.expiringSoonDays}{" "}
                days.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {expiringMembers.map((member) => {
                  const daysLeft = member.currentMembership?.daysRemaining ?? 0;
                  return (
                    <li
                      key={member.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <MemberAvatar
                          fullName={member.fullName}
                          photoUrl={member.photoUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <Link
                            href={`/admin/members/${member.id}`}
                            className="block truncate text-sm font-semibold text-slate-900 hover:text-emerald-700"
                          >
                            {member.fullName}
                          </Link>
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono">{member.gymId}</span>
                            <span>&middot;</span>
                            <span className="font-semibold text-amber-700 tabular-nums">
                              {daysLeft === 0
                                ? "Expires today"
                                : `${daysLeft}d left`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusBadge
                          status="EXPIRING_SOON"
                          className="hidden sm:inline-flex"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setRenewMember(member)}
                        >
                          Renew
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Modals */}
      <QuickWalkInModal
        open={walkInOpen}
        onOpenChange={setWalkInOpen}
        initialPlans={walkInPlans}
      />

      <RegisterMemberModal
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        initialPlans={membershipPlans}
      />

      <RenewMembershipModal
        open={Boolean(renewMember)}
        onOpenChange={(next) => {
          if (!next) setRenewMember(null);
        }}
        member={renewMember}
        initialPlans={membershipPlans}
        onRenewed={({ receipt }) => {
          setReceiptToShow(receipt);
        }}
      />

      <ReceiptModal
        open={Boolean(receiptToShow)}
        onOpenChange={(next) => {
          if (!next) setReceiptToShow(null);
        }}
        receipt={receiptToShow}
      />
    </div>
  );
}
