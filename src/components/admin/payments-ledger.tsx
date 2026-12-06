"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Receipt,
  Search,
} from "lucide-react";

import { VoidPaymentModal } from "@/components/admin/member-lifecycle-modals";
import { ReceiptModal } from "@/components/shared/receipt-modal";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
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
import { downloadReceiptPdf } from "@/lib/client/export-utils";
import { formatManilaDateTime, formatPhp } from "@/lib/date";
import type {
  PaymentStatus,
  PaymentType,
  ReceiptDTO,
} from "@/types/contracts";

export interface PaymentsLedgerProps {
  items: ReceiptDTO[];
  total: number;
  fromYmd: string;
  toYmd: string;
  paymentType: PaymentType | "ALL";
  status: PaymentStatus | "ALL";
  search: string;
  page: number;
  pageSize: number;
}

export function PaymentsLedger({
  items,
  total,
  fromYmd,
  toYmd,
  paymentType,
  status,
  search,
  page,
  pageSize,
}: PaymentsLedgerProps) {
  const router = useRouter();
  const [searchInput, setSearchInput] = React.useState(search);
  const [fromInput, setFromInput] = React.useState(fromYmd);
  const [toInput, setToInput] = React.useState(toYmd);
  const [typeInput, setTypeInput] = React.useState<PaymentType | "ALL">(
    paymentType
  );
  const [statusInput, setStatusInput] = React.useState<PaymentStatus | "ALL">(
    status
  );

  const [receiptToView, setReceiptToView] = React.useState<ReceiptDTO | null>(
    null
  );
  const [paymentToVoid, setPaymentToVoid] = React.useState<ReceiptDTO | null>(
    null
  );

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function applyFilters(overrides?: { page?: number }) {
    const params = new URLSearchParams();
    if (searchInput.trim()) params.set("search", searchInput.trim());
    if (fromInput) params.set("from", fromInput);
    if (toInput) params.set("to", toInput);
    if (typeInput !== "ALL") params.set("type", typeInput);
    if (statusInput !== "ALL") params.set("status", statusInput);
    const pg = overrides?.page ?? 1;
    if (pg > 1) params.set("page", String(pg));

    const qs = params.toString();
    router.push(qs ? `/admin/payments?${qs}` : "/admin/payments");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Payments &amp; Cash Ledger
        </h1>
        <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
          {total} {total === 1 ? "transaction" : "transactions"} &middot;
          Append-only cash ledger (Voided payments are excluded from revenue)
        </p>
      </div>

      {/* Filters Card */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters({ page: 1 });
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
          >
            <div className="lg:col-span-4 space-y-1">
              <Label htmlFor="pay-search">Search</Label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                />
                <Input
                  id="pay-search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Receipt #, Name, GYM-0001…"
                  className="pl-9"
                />
              </div>
            </div>

            <div className="lg:col-span-2 space-y-1">
              <Label htmlFor="pay-from">From (PHT)</Label>
              <Input
                id="pay-from"
                type="date"
                value={fromInput}
                onChange={(e) => setFromInput(e.target.value)}
              />
            </div>

            <div className="lg:col-span-2 space-y-1">
              <Label htmlFor="pay-to">To (PHT)</Label>
              <Input
                id="pay-to"
                type="date"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
              />
            </div>

            <div className="lg:col-span-2 space-y-1">
              <Label htmlFor="pay-type">Type</Label>
              <Select
                id="pay-type"
                value={typeInput}
                onChange={(e) =>
                  setTypeInput(e.target.value as PaymentType | "ALL")
                }
              >
                <option value="ALL">All Types</option>
                <option value="MEMBERSHIP">Membership</option>
                <option value="WALK_IN">Walk-In</option>
              </Select>
            </div>

            <div className="lg:col-span-2 space-y-1">
              <Label htmlFor="pay-status">Status</Label>
              <Select
                id="pay-status"
                value={statusInput}
                onChange={(e) =>
                  setStatusInput(e.target.value as PaymentStatus | "ALL")
                }
              >
                <option value="ALL">All Statuses</option>
                <option value="PAID">Paid</option>
                <option value="VOIDED">Voided</option>
              </Select>
            </div>

            <div className="sm:col-span-2 lg:col-span-12 flex flex-wrap justify-end gap-2 pt-1">
              {(search ||
                fromYmd ||
                toYmd ||
                paymentType !== "ALL" ||
                status !== "ALL") && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push("/admin/payments")}
                >
                  Reset Filters
                </Button>
              )}
              <Button type="submit" variant="secondary">
                Apply Filters
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Ledger Table / Cards */}
      {items.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Receipt className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              No cash payments found
            </h2>
            <p className="text-sm text-slate-500">
              Adjust your date range or search filters to inspect ledger
              entries.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <TableWrapper className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt #</TableHead>
                  <TableHead>Paid At (PHT)</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((receipt) => {
                  const isVoided = receipt.status === "VOIDED";
                  return (
                    <TableRow key={receipt.id}>
                      <TableCell className="font-mono text-xs font-semibold text-slate-900">
                        {receipt.receiptNumber}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatManilaDateTime(receipt.paidAt)}
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-semibold text-slate-900">
                            {receipt.payerName}
                          </p>
                          <p className="font-mono text-xs text-slate-500">
                            {receipt.gymId ?? "Walk-In"}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            receipt.paymentType === "MEMBERSHIP"
                              ? "emerald"
                              : "amber"
                          }
                        >
                          {receipt.paymentType === "MEMBERSHIP"
                            ? "MEMBERSHIP"
                            : "WALK-IN"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-slate-700">
                        {receipt.planNameSnapshot}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "tabular-nums font-bold",
                          isVoided
                            ? "text-red-600 line-through"
                            : "text-slate-900"
                        )}
                      >
                        {formatPhp(receipt.amount)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={receipt.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setReceiptToView(receipt)}
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>View</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Download PDF for ${receipt.receiptNumber}`}
                            onClick={() => downloadReceiptPdf(receipt)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                          {receipt.status === "PAID" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setPaymentToVoid(receipt)}
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            >
                              <Ban className="h-3.5 w-3.5" />
                              <span>Void</span>
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableWrapper>

          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {items.map((receipt) => {
              const isVoided = receipt.status === "VOIDED";
              return (
                <Card key={receipt.id}>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-slate-900">
                          {receipt.receiptNumber}
                        </p>
                        <p className="text-sm font-bold text-slate-900 mt-0.5">
                          {receipt.payerName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {receipt.planNameSnapshot} &middot;{" "}
                          {receipt.gymId ?? "Walk-In"}
                        </p>
                      </div>
                      <div className="text-right space-y-1">
                        <StatusBadge status={receipt.status} />
                        <p
                          className={cn(
                            "text-base font-extrabold tabular-nums",
                            isVoided
                              ? "text-red-600 line-through"
                              : "text-slate-900"
                          )}
                        >
                          {formatPhp(receipt.amount)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatManilaDateTime(receipt.paidAt)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setReceiptToView(receipt)}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Receipt</span>
                        </Button>
                        {receipt.status === "PAID" && (
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => setPaymentToVoid(receipt)}
                          >
                            Void
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
          <p className="text-xs text-slate-600 tabular-nums">
            Page {page} of {totalPages} ({total} total)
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

      <ReceiptModal
        open={Boolean(receiptToView)}
        onOpenChange={(next) => {
          if (!next) setReceiptToView(null);
        }}
        receipt={receiptToView}
      />

      <VoidPaymentModal
        open={Boolean(paymentToVoid)}
        onOpenChange={(next) => {
          if (!next) setPaymentToVoid(null);
        }}
        receipt={paymentToVoid}
      />
    </div>
  );
}
