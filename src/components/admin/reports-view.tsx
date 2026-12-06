"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  BarChart3,
  CalendarCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  getAttendanceReportAction,
  getIncomeReportAction,
  getMembershipReportAction,
} from "@/actions/reports";
import { ReceiptModal } from "@/components/shared/receipt-modal";
import {
  resolveMemberDisplayStatus,
  StatusBadge,
} from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableWrapper,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/client/cn";
import { downloadReportPdf, exportToCsv } from "@/lib/client/export-utils";
import {
  addDaysToYmd,
  formatManilaDate,
  formatManilaDateTime,
  formatPhp,
} from "@/lib/date";
import type {
  AttendanceReportDTO,
  IncomeReportDTO,
  MemberStatus,
  MembershipReportDTO,
  ReceiptDTO,
} from "@/types/contracts";

type ReportTab = "income" | "attendance" | "memberships";
type DatePreset = "daily" | "weekly" | "monthly" | "custom";
type MembershipCategory =
  | "ALL"
  | MemberStatus
  | "EXPIRING_SOON"
  | "NEWLY_REGISTERED";

export interface ReportsViewProps {
  todayPht: string;
  gymName: string;
  initialFromYmd: string;
  initialToYmd: string;
  initialIncome: IncomeReportDTO | null;
  initialAttendance: AttendanceReportDTO | null;
  initialMemberships: MembershipReportDTO | null;
}

export function ReportsView({
  todayPht,
  gymName,
  initialFromYmd,
  initialToYmd,
  initialIncome,
  initialAttendance,
  initialMemberships,
}: ReportsViewProps) {
  const [activeTab, setActiveTab] = React.useState<ReportTab>("income");
  const [preset, setPreset] = React.useState<DatePreset>("monthly");
  const [fromYmd, setFromYmd] = React.useState(initialFromYmd);
  const [toYmd, setToYmd] = React.useState(initialToYmd);

  const [incomeData, setIncomeData] = React.useState<IncomeReportDTO | null>(
    initialIncome
  );
  const [attendanceData, setAttendanceData] =
    React.useState<AttendanceReportDTO | null>(initialAttendance);
  const [membershipData, setMembershipData] =
    React.useState<MembershipReportDTO | null>(initialMemberships);

  const [attendanceSearch, setAttendanceSearch] = React.useState("");
  const [membershipCategory, setMembershipCategory] =
    React.useState<MembershipCategory>("ALL");

  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [receiptToView, setReceiptToView] = React.useState<ReceiptDTO | null>(
    null
  );
  const chartsMounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const fetchAllReports = React.useCallback(
    async (
      nextFrom: string,
      nextTo: string,
      nextSearch: string,
      nextCategory: MembershipCategory
    ) => {
      if (!nextFrom || !nextTo) return;
      if (nextFrom > nextTo) {
        setError("End date must be on or after start date.");
        return;
      }

      setIsLoading(true);
      setError(null);
      try {
        const [incRes, attRes, memRes] = await Promise.all([
          getIncomeReportAction({ fromYmd: nextFrom, toYmd: nextTo }),
          getAttendanceReportAction({
            fromYmd: nextFrom,
            toYmd: nextTo,
            search: nextSearch.trim() || undefined,
          }),
          getMembershipReportAction({
            fromYmd: nextFrom,
            toYmd: nextTo,
            category: nextCategory,
          }),
        ]);

        if (!incRes.ok) {
          setError(incRes.error);
          return;
        }
        if (!attRes.ok) {
          setError(attRes.error);
          return;
        }
        if (!memRes.ok) {
          setError(memRes.error);
          return;
        }

        setIncomeData(incRes.data);
        setAttendanceData(attRes.data);
        setMembershipData(memRes.data);
      } catch {
        setError("Failed to refresh reports. Please try again.");
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  function handlePresetSelect(nextPreset: Exclude<DatePreset, "custom">) {
    let nextFrom = todayPht;
    const nextTo = todayPht;

    if (nextPreset === "weekly") {
      nextFrom = addDaysToYmd(todayPht, -6);
    } else if (nextPreset === "monthly") {
      nextFrom = `${todayPht.slice(0, 8)}01`;
    }

    setPreset(nextPreset);
    setFromYmd(nextFrom);
    setToYmd(nextTo);
    void fetchAllReports(
      nextFrom,
      nextTo,
      attendanceSearch,
      membershipCategory
    );
  }

  async function handleMembershipCategoryChange(nextCat: MembershipCategory) {
    setMembershipCategory(nextCat);
    setIsLoading(true);
    setError(null);
    try {
      const res = await getMembershipReportAction({
        fromYmd,
        toYmd,
        category: nextCat,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMembershipData(res.data);
    } catch {
      setError("Failed to filter membership report.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleAttendanceSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      const res = await getAttendanceReportAction({
        fromYmd,
        toYmd,
        search: attendanceSearch.trim() || undefined,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setAttendanceData(res.data);
    } catch {
      setError("Failed to filter attendance logs.");
    } finally {
      setIsLoading(false);
    }
  }

  function handleExportCsv() {
    if (activeTab === "income" && incomeData) {
      exportToCsv(
        `gymflow-income-${fromYmd}-to-${toYmd}.csv`,
        [
          "Receipt #",
          "Date/Time (PHT)",
          "Type",
          "Customer",
          "Gym ID",
          "Plan",
          "Amount (PHP)",
          "Status",
        ],
        incomeData.transactions.map((t) => [
          t.receiptNumber,
          `${formatManilaDateTime(t.paidAt)} PHT`,
          t.paymentType,
          t.payerName,
          t.gymId ?? "Walk-In",
          t.planNameSnapshot,
          t.amount,
          t.status,
        ])
      );
      return;
    }

    if (activeTab === "attendance" && attendanceData) {
      exportToCsv(
        `gymflow-attendance-${fromYmd}-to-${toYmd}.csv`,
        ["Gym ID", "Full Name", "Method", "Checked In At (PHT)"],
        attendanceData.memberLogs.map((log) => [
          log.gymId,
          log.fullName,
          log.method,
          `${formatManilaDateTime(log.checkedInAt)} PHT`,
        ])
      );
      return;
    }

    if (activeTab === "memberships" && membershipData) {
      exportToCsv(
        `gymflow-memberships-${fromYmd}-to-${toYmd}.csv`,
        [
          "Gym ID",
          "Full Name",
          "Contact",
          "Status",
          "Plan",
          "Start Date",
          "End Date",
          "Days Remaining",
        ],
        membershipData.members.map((m) => [
          m.gymId,
          m.fullName,
          m.contactNumber,
          resolveMemberDisplayStatus(m),
          m.currentMembership?.planName ?? "—",
          m.currentMembership?.startDate ?? "—",
          m.currentMembership?.endDate ?? "—",
          m.currentMembership?.daysRemaining ?? 0,
        ])
      );
    }
  }

  function handleExportPdf() {
    const rangeLabel = `${formatManilaDate(fromYmd)} — ${formatManilaDate(toYmd)} (PHT)`;

    if (activeTab === "income" && incomeData) {
      downloadReportPdf({
        title: "Income & Cash Sales Report",
        subtitle: "Verified Cash Ledger (Voided Excluded from Revenue)",
        dateRangeLabel: rangeLabel,
        gymName,
        summaryItems: [
          {
            label: "Total Paid Revenue",
            value: formatPhp(incomeData.totalRevenue),
          },
          {
            label: "Paid Transactions",
            value: String(incomeData.transactionCount),
          },
          {
            label: "Voided Receipts",
            value: String(incomeData.voidedCount),
          },
        ],
        columns: [
          "Receipt #",
          "Paid At (PHT)",
          "Customer",
          "Plan",
          "Amount",
          "Status",
        ],
        rows: incomeData.transactions.map((t) => [
          t.receiptNumber,
          formatManilaDateTime(t.paidAt),
          t.payerName,
          t.planNameSnapshot,
          formatPhp(t.amount),
          t.status,
        ]),
        filename: `gymflow-income-${fromYmd}-to-${toYmd}.pdf`,
      });
      return;
    }

    if (activeTab === "attendance" && attendanceData) {
      downloadReportPdf({
        title: "Attendance & Peak Hours Report",
        subtitle: "Check-In Volume Breakdown",
        dateRangeLabel: rangeLabel,
        gymName,
        summaryItems: [
          {
            label: "Total Check-Ins",
            value: String(attendanceData.totalCheckIns),
          },
          {
            label: "Member Check-Ins",
            value: String(attendanceData.memberCheckIns),
          },
          {
            label: "Walk-In Visits",
            value: String(attendanceData.walkInCheckIns),
          },
        ],
        columns: ["Gym ID", "Member Name", "Method", "Checked In At (PHT)"],
        rows: attendanceData.memberLogs.map((log) => [
          log.gymId,
          log.fullName,
          log.method,
          formatManilaDateTime(log.checkedInAt),
        ]),
        filename: `gymflow-attendance-${fromYmd}-to-${toYmd}.pdf`,
      });
      return;
    }

    if (activeTab === "memberships" && membershipData) {
      downloadReportPdf({
        title: "Membership Status Report",
        subtitle: `Category: ${membershipCategory.replace("_", " ")}`,
        dateRangeLabel: rangeLabel,
        gymName,
        summaryItems: [
          { label: "Active", value: String(membershipData.counts.active) },
          {
            label: "Expiring Soon",
            value: String(membershipData.counts.expiringSoon),
          },
          { label: "Expired", value: String(membershipData.counts.expired) },
          { label: "Frozen", value: String(membershipData.counts.frozen) },
        ],
        columns: [
          "Gym ID",
          "Full Name",
          "Status",
          "Plan",
          "Expiry Date",
          "Days Left",
        ],
        rows: membershipData.members.map((m) => [
          m.gymId,
          m.fullName,
          resolveMemberDisplayStatus(m),
          m.currentMembership?.planName ?? "—",
          m.currentMembership?.endDate ?? "—",
          m.currentMembership?.daysRemaining ?? 0,
        ]),
        filename: `gymflow-memberships-${fromYmd}-to-${toYmd}.pdf`,
      });
    }
  }

  const peakHourSeries = React.useMemo(() => {
    if (!attendanceData) return [];
    return attendanceData.byHour.filter(
      (h) => (h.hour >= 5 && h.hour <= 22) || h.count > 0
    );
  }, [attendanceData]);

  return (
    <div className="space-y-6">
      {/* Header + Export Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Reports &amp; Analytics
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            PHT Range: {formatManilaDate(fromYmd)} &mdash;{" "}
            {formatManilaDate(toYmd)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="button" variant="outline" onClick={handleExportCsv}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span>Export CSV</span>
          </Button>
          <Button type="button" variant="primary" onClick={handleExportPdf}>
            <Download className="h-4 w-4" />
            <span>Export PDF</span>
          </Button>
        </div>
      </div>

      {/* PHT Date Range Filter Bar */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Date range presets"
              className="flex flex-wrap items-center gap-2"
            >
              {(
                [
                  { id: "daily", label: "Daily (Today)" },
                  { id: "weekly", label: "Weekly (7 Days)" },
                  { id: "monthly", label: "Monthly (MTD)" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={preset === item.id}
                  onClick={() => handlePresetSelect(item.id)}
                  className={cn(
                    "min-h-[40px] rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    preset === item.id
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {isLoading && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Updating reports…
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPreset("custom");
              void fetchAllReports(
                fromYmd,
                toYmd,
                attendanceSearch,
                membershipCategory
              );
            }}
            className="flex flex-wrap items-end gap-3 pt-2 border-t border-slate-100"
          >
            <div className="space-y-1">
              <Label htmlFor="rep-from">From (PHT)</Label>
              <Input
                id="rep-from"
                type="date"
                value={fromYmd}
                onChange={(e) => {
                  setPreset("custom");
                  setFromYmd(e.target.value);
                }}
                className="w-44"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rep-to">To (PHT)</Label>
              <Input
                id="rep-to"
                type="date"
                value={toYmd}
                onChange={(e) => {
                  setPreset("custom");
                  setToYmd(e.target.value);
                }}
                className="w-44"
              />
            </div>
            <Button type="submit" variant="secondary" disabled={isLoading}>
              Apply Custom Range
            </Button>
          </form>
        </CardContent>
      </Card>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* 3 Report Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as ReportTab)}
      >
        <TabsList aria-label="Report categories">
          <TabsTrigger value="income">
            <BarChart3 className="h-4 w-4" />
            <span>Income / Sales</span>
          </TabsTrigger>
          <TabsTrigger value="attendance">
            <CalendarCheck className="h-4 w-4" />
            <span>Attendance</span>
          </TabsTrigger>
          <TabsTrigger value="memberships">
            <Users className="h-4 w-4" />
            <span>Memberships</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Income / Sales */}
        <TabsContent value="income" className="space-y-6">
          {incomeData && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Total Paid Cash Revenue
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums text-emerald-700">
                      {formatPhp(incomeData.totalRevenue)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Excludes voided transactions
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Paid Transactions
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums text-slate-900">
                      {incomeData.transactionCount}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Verified cash receipts
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Voided Receipts
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums text-red-700">
                      {incomeData.voidedCount}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Excluded from totals
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Daily Revenue Chart */}
              <Card>
                <CardHeader>
                  <CardTitle>Daily Cash Revenue (PHT)</CardTitle>
                  <CardDescription>
                    Total verified cash collected per calendar day
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="h-72 w-full min-w-0">
                    {chartsMounted && (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={incomeData.dailySeries}
                          margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="#E2E8F0"
                          />
                          <XAxis
                            dataKey="date"
                            tick={{ fontSize: 11, fill: "#475569" }}
                            tickFormatter={(val: string) => val.slice(5)}
                          />
                          <YAxis
                            tick={{ fontSize: 11, fill: "#475569" }}
                            tickFormatter={(val: number) =>
                              `₱${val.toLocaleString("en-PH")}`
                            }
                          />
                          <Tooltip
                            formatter={(val) => [
                              formatPhp(Number(val ?? 0)),
                              "Revenue",
                            ]}
                            labelFormatter={(label) =>
                              formatManilaDate(String(label))
                            }
                          />
                          <Bar
                            dataKey="totalAmount"
                            fill="#059669"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Breakdown by Plan */}
              <Card>
                <CardHeader>
                  <CardTitle>Revenue by Plan</CardTitle>
                </CardHeader>
                <CardContent>
                  {incomeData.byPlan.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4 text-center">
                      No paid transactions in this date range.
                    </p>
                  ) : (
                    <TableWrapper>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Plan</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead>Count</TableHead>
                            <TableHead className="text-right">
                              Total Revenue
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {incomeData.byPlan.map((row) => (
                            <TableRow
                              key={`${row.planName}-${row.paymentType}`}
                            >
                              <TableCell className="font-semibold text-slate-900">
                                {row.planName}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    row.paymentType === "MEMBERSHIP"
                                      ? "emerald"
                                      : "amber"
                                  }
                                >
                                  {row.paymentType === "MEMBERSHIP"
                                    ? "MEMBERSHIP"
                                    : "WALK-IN"}
                                </Badge>
                              </TableCell>
                              <TableCell className="tabular-nums">
                                {row.count}
                              </TableCell>
                              <TableCell className="text-right tabular-nums font-bold text-slate-900">
                                {formatPhp(row.totalAmount)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableWrapper>
                  )}
                </CardContent>
              </Card>

              {/* Transactions in Range */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    Transactions ({incomeData.transactions.length})
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {incomeData.transactions.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4 text-center">
                      No transactions in this range.
                    </p>
                  ) : (
                    <TableWrapper>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Receipt #</TableHead>
                            <TableHead>Paid At (PHT)</TableHead>
                            <TableHead>Customer</TableHead>
                            <TableHead>Plan</TableHead>
                            <TableHead>Amount</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">
                              Receipt
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {incomeData.transactions.map((t) => (
                            <TableRow key={t.id}>
                              <TableCell className="font-mono text-xs font-semibold">
                                {t.receiptNumber}
                              </TableCell>
                              <TableCell className="tabular-nums text-xs text-slate-600">
                                {formatManilaDateTime(t.paidAt)}
                              </TableCell>
                              <TableCell className="font-semibold text-slate-900">
                                {t.payerName}
                              </TableCell>
                              <TableCell>{t.planNameSnapshot}</TableCell>
                              <TableCell className="tabular-nums font-bold">
                                {formatPhp(t.amount)}
                              </TableCell>
                              <TableCell>
                                <StatusBadge status={t.status} />
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setReceiptToView(t)}
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  <span>View</span>
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableWrapper>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        {/* Tab 2: Attendance */}
        <TabsContent value="attendance" className="space-y-6">
          {attendanceData && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Total Check-Ins
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums text-slate-900">
                      {attendanceData.totalCheckIns}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Member Check-Ins
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums text-emerald-700">
                      {attendanceData.memberCheckIns}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Walk-In Visits
                    </p>
                    <p className="mt-2 text-3xl font-extrabold tabular-nums text-amber-700">
                      {attendanceData.walkInCheckIns}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Check-Ins by Day of Week</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64 w-full min-w-0">
                      {chartsMounted && (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={attendanceData.byDayOfWeek}>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="#E2E8F0"
                            />
                            <XAxis
                              dataKey="day"
                              tick={{ fontSize: 12, fill: "#475569" }}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fontSize: 11, fill: "#475569" }}
                            />
                            <Tooltip />
                            <Bar
                              dataKey="count"
                              name="Visits"
                              fill="#0F172A"
                              radius={[6, 6, 0, 0]}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Peak Hours (Asia/Manila PHT)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="h-64 w-full min-w-0">
                      {chartsMounted && (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={peakHourSeries}>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="#E2E8F0"
                            />
                            <XAxis
                              dataKey="label"
                              tick={{ fontSize: 10, fill: "#475569" }}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fontSize: 11, fill: "#475569" }}
                            />
                            <Tooltip />
                            <Bar
                              dataKey="count"
                              name="Visits"
                              fill="#059669"
                              radius={[6, 6, 0, 0]}
                            />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Member Visit History */}
              <Card>
                <CardHeader className="flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div>
                    <CardTitle>
                      Member Visit History ({attendanceData.memberLogs.length})
                    </CardTitle>
                    <CardDescription>
                      Check-in timestamps in PHT (check-in only).
                    </CardDescription>
                  </div>
                  <form
                    onSubmit={handleAttendanceSearchSubmit}
                    className="flex gap-2 w-full sm:w-auto"
                  >
                    <div className="relative flex-1 sm:w-64">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                      />
                      <Input
                        value={attendanceSearch}
                        onChange={(e) => setAttendanceSearch(e.target.value)}
                        placeholder="Filter by Name or GYM-ID…"
                        className="pl-9"
                      />
                    </div>
                    <Button type="submit" variant="secondary">
                      Filter
                    </Button>
                  </form>
                </CardHeader>
                <CardContent>
                  {attendanceData.memberLogs.length === 0 ? (
                    <p className="text-sm text-slate-500 py-6 text-center">
                      No member check-ins matched your filter.
                    </p>
                  ) : (
                    <TableWrapper>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Gym ID</TableHead>
                            <TableHead>Member Name</TableHead>
                            <TableHead>Method</TableHead>
                            <TableHead>Checked In At (PHT)</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {attendanceData.memberLogs.map((log) => (
                            <TableRow key={log.id}>
                              <TableCell className="font-mono text-xs font-semibold">
                                {log.gymId}
                              </TableCell>
                              <TableCell className="font-semibold text-slate-900">
                                {log.fullName}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={
                                    log.method === "QR" ? "emerald" : "slate"
                                  }
                                >
                                  {log.method}
                                </Badge>
                              </TableCell>
                              <TableCell className="tabular-nums text-xs text-slate-600">
                                {formatManilaDateTime(log.checkedInAt)} PHT
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableWrapper>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        {/* Tab 3: Memberships */}
        <TabsContent value="memberships" className="space-y-6">
          {membershipData && (
            <>
              {/* 6-Tile Status Summary */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                {(
                  [
                    {
                      key: "ACTIVE",
                      label: "Active",
                      count: membershipData.counts.active,
                      tone: "border-emerald-200 bg-emerald-50 text-emerald-900",
                    },
                    {
                      key: "EXPIRING_SOON",
                      label: "Expiring Soon",
                      count: membershipData.counts.expiringSoon,
                      tone: "border-amber-200 bg-amber-50 text-amber-900",
                    },
                    {
                      key: "EXPIRED",
                      label: "Expired",
                      count: membershipData.counts.expired,
                      tone: "border-red-200 bg-red-50 text-red-900",
                    },
                    {
                      key: "FROZEN",
                      label: "Frozen",
                      count: membershipData.counts.frozen,
                      tone: "border-amber-300 bg-amber-50/80 text-amber-950",
                    },
                    {
                      key: "INACTIVE",
                      label: "Inactive",
                      count: membershipData.counts.inactive,
                      tone: "border-slate-200 bg-slate-100 text-slate-800",
                    },
                    {
                      key: "NEWLY_REGISTERED",
                      label: "New in Range",
                      count: membershipData.counts.newlyRegistered,
                      tone: "border-slate-200 bg-white text-slate-900",
                    },
                  ] as const
                ).map((tile) => {
                  const selected = membershipCategory === tile.key;
                  return (
                    <button
                      key={tile.key}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        handleMembershipCategoryChange(
                          selected ? "ALL" : tile.key
                        )
                      }
                      className={cn(
                        "rounded-xl border p-4 text-left transition-all cursor-pointer",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600",
                        tile.tone,
                        selected && "ring-2 ring-emerald-600 shadow-xs"
                      )}
                    >
                      <p className="text-[11px] font-semibold uppercase tracking-wider opacity-80">
                        {tile.label}
                      </p>
                      <p className="mt-1.5 text-2xl font-extrabold tabular-nums">
                        {tile.count}
                      </p>
                    </button>
                  );
                })}
              </div>

              <Card>
                <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
                  <div>
                    <CardTitle>
                      Members ({membershipData.members.length})
                    </CardTitle>
                    <CardDescription>
                      Showing category:{" "}
                      <span className="font-semibold">
                        {membershipCategory.replace("_", " ")}
                      </span>
                    </CardDescription>
                  </div>
                  {membershipCategory !== "ALL" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleMembershipCategoryChange("ALL")}
                    >
                      Show All
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  {membershipData.members.length === 0 ? (
                    <p className="text-sm text-slate-500 py-6 text-center">
                      No members in this category.
                    </p>
                  ) : (
                    <TableWrapper>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Gym ID</TableHead>
                            <TableHead>Member Name</TableHead>
                            <TableHead>Contact</TableHead>
                            <TableHead>Plan</TableHead>
                            <TableHead>End Date</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {membershipData.members.map((m) => (
                            <TableRow key={m.id}>
                              <TableCell className="font-mono text-xs font-semibold">
                                <Link
                                  href={`/admin/members/${m.id}`}
                                  className="text-emerald-700 hover:underline"
                                >
                                  {m.gymId}
                                </Link>
                              </TableCell>
                              <TableCell className="font-semibold text-slate-900">
                                <Link
                                  href={`/admin/members/${m.id}`}
                                  className="hover:text-emerald-700"
                                >
                                  {m.fullName}
                                </Link>
                              </TableCell>
                              <TableCell className="tabular-nums text-xs text-slate-600">
                                {m.contactNumber}
                              </TableCell>
                              <TableCell>
                                {m.currentMembership?.planName ?? "—"}
                              </TableCell>
                              <TableCell className="tabular-nums text-xs text-slate-700">
                                {m.currentMembership
                                  ? formatManilaDate(
                                      m.currentMembership.endDate
                                    )
                                  : "—"}
                              </TableCell>
                              <TableCell>
                                <StatusBadge
                                  status={resolveMemberDisplayStatus(m)}
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableWrapper>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>
      </Tabs>

      <ReceiptModal
        open={Boolean(receiptToView)}
        onOpenChange={(next) => {
          if (!next) setReceiptToView(null);
        }}
        receipt={receiptToView}
      />
    </div>
  );
}
