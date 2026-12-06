"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  UserPlus,
} from "lucide-react";

import { getReceiptByNumberAction } from "@/actions/payments";
import { logWalkInAction } from "@/actions/walkins";
import { ReceiptModal } from "@/components/shared/receipt-modal";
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
import { cn } from "@/lib/client/cn";
import { formatManilaDateTime, formatPhp } from "@/lib/date";
import type { PlanDTO, ReceiptDTO } from "@/types/contracts";

export interface WalkInHistoryItem {
  id: string;
  guestName: string | null;
  notes: string | null;
  planName: string;
  amount: string;
  visitedAt: string;
  receiptNumber: string;
}

export interface WalkInsViewProps {
  walkInPlans: PlanDTO[];
  todayWalkInCount: number;
  todayWalkInCash: string;
  items: WalkInHistoryItem[];
  total: number;
  fromYmd: string;
  toYmd: string;
  page: number;
  pageSize: number;
}

export function WalkInsView({
  walkInPlans,
  todayWalkInCount,
  todayWalkInCash,
  items,
  total,
  fromYmd,
  toYmd,
  page,
  pageSize,
}: WalkInsViewProps) {
  const router = useRouter();

  const defaultPlanId = React.useMemo(() => {
    if (walkInPlans.length === 0) return "";
    const adult = walkInPlans.find((p) => /adult/i.test(p.name));
    return (adult ?? walkInPlans[0]).id;
  }, [walkInPlans]);

  const [selectedPlanId, setSelectedPlanId] = React.useState(defaultPlanId);
  const [guestName, setGuestName] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [entryError, setEntryError] = React.useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = React.useState<ReceiptDTO | null>(null);

  const [filterFrom, setFilterFrom] = React.useState(fromYmd);
  const [filterTo, setFilterTo] = React.useState(toYmd);
  const [receiptModalData, setReceiptModalData] =
    React.useState<ReceiptDTO | null>(null);
  const [loadingReceiptNo, setLoadingReceiptNo] = React.useState<string | null>(
    null
  );

  const effectivePlanId = walkInPlans.some((p) => p.id === selectedPlanId)
    ? selectedPlanId
    : defaultPlanId;
  const selectedPlan =
    walkInPlans.find((p) => p.id === effectivePlanId) ?? null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  async function handleQuickLog(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan || isSubmitting) return;

    setIsSubmitting(true);
    setEntryError(null);
    setLastReceipt(null);
    try {
      const res = await logWalkInAction({
        planId: selectedPlan.id,
        guestName: guestName.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      if (!res.ok) {
        setEntryError(res.error);
        return;
      }

      setLastReceipt(res.data.receipt);
      setGuestName("");
      setNotes("");
      router.refresh();
    } catch {
      setEntryError("Failed to log walk-in entry. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  function applyFilters(next: { from?: string; to?: string; page?: number }) {
    const params = new URLSearchParams();
    const f = next.from !== undefined ? next.from : filterFrom;
    const t = next.to !== undefined ? next.to : filterTo;
    const pg = next.page !== undefined ? next.page : 1;

    if (f) params.set("from", f);
    if (t) params.set("to", t);
    if (pg > 1) params.set("page", String(pg));

    const qs = params.toString();
    router.push(qs ? `/admin/walk-ins?${qs}` : "/admin/walk-ins");
  }

  async function handleViewReceipt(receiptNumber: string) {
    if (loadingReceiptNo) return;
    setLoadingReceiptNo(receiptNumber);
    try {
      const res = await getReceiptByNumberAction(receiptNumber);
      if (res.ok) {
        setReceiptModalData(res.data);
      } else {
        setEntryError(res.error);
      }
    } catch {
      setEntryError("Unable to load receipt details.");
    } finally {
      setLoadingReceiptNo(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Quick Walk-Ins
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          1-tap guest entry with instant sequential cash receipt generation.
        </p>
      </div>

      {/* Top Grid: Quick Entry + Today KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Quick Walk-In Entry Panel */}
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-emerald-600" />
              <span>Log Walk-In Guest</span>
            </CardTitle>
            <CardDescription>
              Tap a walk-in rate tile and confirm cash payment.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {entryError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <span>{entryError}</span>
              </div>
            )}

            {lastReceipt && (
              <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-bold text-emerald-950">
                      Walk-In Logged &mdash;{" "}
                      <span className="font-mono">
                        {lastReceipt.receiptNumber}
                      </span>
                    </p>
                    <p className="text-xs text-emerald-800 tabular-nums">
                      {lastReceipt.payerName} &middot;{" "}
                      {lastReceipt.planNameSnapshot} &middot;{" "}
                      {formatPhp(lastReceipt.amount)}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setReceiptModalData(lastReceipt)}
                >
                  <FileText className="h-4 w-4" />
                  <span>View / Print Receipt</span>
                </Button>
              </div>
            )}

            <form onSubmit={handleQuickLog} className="space-y-4">
              {walkInPlans.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  No active Walk-In plans available. Create or activate one in
                  Plans &amp; Pricing.
                </div>
              ) : (
                <div
                  role="radiogroup"
                  aria-label="Walk-in rate"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  {walkInPlans.map((plan) => {
                    const selected = plan.id === effectivePlanId;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={cn(
                          "flex min-h-[76px] items-center justify-between rounded-xl border-2 px-4 py-3 text-left transition-colors cursor-pointer",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2",
                          selected
                            ? "border-emerald-600 bg-emerald-50 text-slate-900"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        )}
                      >
                        <span className="text-sm font-bold">{plan.name}</span>
                        <span className="text-xl font-extrabold tabular-nums text-emerald-700">
                          {formatPhp(plan.price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="inline-walkin-guest">
                    Guest Name (Optional)
                  </Label>
                  <Input
                    id="inline-walkin-guest"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="e.g. Carlo Reyes (optional)"
                    maxLength={120}
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="inline-walkin-notes">Notes (Optional)</Label>
                  <Input
                    id="inline-walkin-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional note…"
                    maxLength={500}
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-sm">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                    Payment: CASH (Full Payment)
                  </span>
                  <span className="font-bold text-slate-900 tabular-nums">
                    Amount Due:{" "}
                    {selectedPlan ? formatPhp(selectedPlan.price) : "₱0.00"}
                  </span>
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={isSubmitting || !selectedPlan}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Logging…</span>
                    </>
                  ) : (
                    <span>Confirm Cash &amp; Log Walk-In</span>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Today's Walk-In KPIs */}
        <div className="lg:col-span-4 space-y-4">
          <Card>
            <CardContent className="p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Today&rsquo;s Walk-Ins
                </span>
                <UserPlus className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-slate-900">
                {todayWalkInCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Total guest visits today (PHT)
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Today&rsquo;s Walk-In Cash
                </span>
                <Banknote className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums text-emerald-700">
                {formatPhp(todayWalkInCash)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Verified paid walk-in revenue (excludes voided)
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Walk-In History Filter & Table */}
      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <CardTitle>Walk-In History ({total})</CardTitle>
            <CardDescription>
              Filter historical guest visits by Asia/Manila (PHT) date range.
            </CardDescription>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters({ page: 1 });
            }}
            className="flex flex-wrap items-end gap-2.5"
          >
            <div className="space-y-1">
              <Label htmlFor="walkin-from">From (PHT)</Label>
              <Input
                id="walkin-from"
                type="date"
                value={filterFrom}
                onChange={(e) => setFilterFrom(e.target.value)}
                className="w-40"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="walkin-to">To (PHT)</Label>
              <Input
                id="walkin-to"
                type="date"
                value={filterTo}
                onChange={(e) => setFilterTo(e.target.value)}
                className="w-40"
              />
            </div>
            <Button type="submit" variant="secondary" size="md">
              Filter
            </Button>
            {(fromYmd || toYmd) && (
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => {
                  setFilterFrom("");
                  setFilterTo("");
                  router.push("/admin/walk-ins");
                }}
              >
                Clear
              </Button>
            )}
          </form>
        </CardHeader>

        <CardContent>
          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
              No walk-in entries found for the selected filter.
            </div>
          ) : (
            <TableWrapper>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Visited At (PHT)</TableHead>
                    <TableHead>Guest Name</TableHead>
                    <TableHead>Rate Plan</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Receipt #</TableHead>
                    <TableHead>Notes</TableHead>
                    <TableHead className="text-right">Receipt</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatManilaDateTime(row.visitedAt)}
                      </TableCell>
                      <TableCell className="font-semibold text-slate-900">
                        {row.guestName ?? "Walk-in Guest"}
                      </TableCell>
                      <TableCell className="text-slate-700">
                        {row.planName}
                      </TableCell>
                      <TableCell className="tabular-nums font-semibold text-slate-900">
                        {formatPhp(row.amount)}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold text-slate-800">
                        {row.receiptNumber}
                      </TableCell>
                      <TableCell className="text-xs text-slate-500 max-w-[200px] truncate">
                        {row.notes ?? "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={loadingReceiptNo === row.receiptNumber}
                          onClick={() => handleViewReceipt(row.receiptNumber)}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>
                            {loadingReceiptNo === row.receiptNumber
                              ? "Loading…"
                              : "View"}
                          </span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableWrapper>
          )}

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between gap-4">
              <p className="text-xs text-slate-600 tabular-nums">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => applyFilters({ page: page - 1 })}
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Previous</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => applyFilters({ page: page + 1 })}
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <ReceiptModal
        open={Boolean(receiptModalData)}
        onOpenChange={(next) => {
          if (!next) setReceiptModalData(null);
        }}
        receipt={receiptModalData}
      />
    </div>
  );
}
