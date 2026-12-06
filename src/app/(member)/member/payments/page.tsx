"use client";

import * as React from "react";
import { Eye, Receipt } from "lucide-react";

import { getMemberPaymentsAction } from "@/actions/portal";
import { ReceiptModal } from "@/components/shared/receipt-modal";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatManilaDateTime, formatPhp } from "@/lib/date";
import type { ReceiptDTO } from "@/types/contracts";

export default function MemberPaymentsPage() {
  const [items, setItems] = React.useState<ReceiptDTO[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = React.useState<ReceiptDTO | null>(
    null
  );
  const pageSize = 20;

  const fetchPage = React.useCallback(async (targetPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);

    const res = await getMemberPaymentsAction({ page: targetPage, pageSize });
    if (!res.ok) {
      setError(res.error);
    } else {
      setItems((prev) => (append ? [...prev, ...res.data.items] : res.data.items));
      setTotal(res.data.total);
      setPage(targetPage);
    }

    setLoading(false);
    setLoadingMore(false);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      const res = await getMemberPaymentsAction({ page: 1, pageSize });
      if (cancelled) return;
      if (!res.ok) {
        setError(res.error);
      } else {
        setItems(res.data.items);
        setTotal(res.data.total);
        setPage(1);
      }
      setLoading(false);
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="print:hidden">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Payment Receipts
        </h1>
        <p className="text-sm text-slate-600">
          Your cash payment history and downloadable digital receipts.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 print:hidden">
          {error}
        </div>
      )}

      <div className="space-y-3 print:hidden">
        {loading ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              Loading payment history...
            </CardContent>
          </Card>
        ) : items.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No payment records found.
            </CardContent>
          </Card>
        ) : (
          items.map((receipt) => (
            <Card key={receipt.id}>
              <CardContent className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-slate-700">
                      {receipt.receiptNumber}
                    </span>
                    <StatusBadge status={receipt.status} />
                  </div>
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {receipt.planNameSnapshot}
                  </p>
                  <p className="text-xs tabular-nums text-slate-500">
                    {formatManilaDateTime(receipt.paidAt)}
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-end gap-2">
                  <span
                    className={`text-base font-extrabold tabular-nums ${
                      receipt.status === "VOIDED"
                        ? "text-slate-400 line-through"
                        : "text-slate-900"
                    }`}
                  >
                    {formatPhp(receipt.amount)}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedReceipt(receipt)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    View / PDF
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}

        {items.length < total && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={loadingMore}
            onClick={() => void fetchPage(page + 1, true)}
          >
            {loadingMore ? "Loading..." : `Load More (${items.length} of ${total})`}
          </Button>
        )}
      </div>

      {items.length > 0 && !selectedReceipt && (
        <div className="hidden items-center gap-2 text-xs text-slate-400">
          <Receipt className="h-3.5 w-3.5" />
          Select a receipt to view or download PDF.
        </div>
      )}

      <ReceiptModal
        open={Boolean(selectedReceipt)}
        onOpenChange={(open) => {
          if (!open) setSelectedReceipt(null);
        }}
        receipt={selectedReceipt}
      />
    </div>
  );
}
