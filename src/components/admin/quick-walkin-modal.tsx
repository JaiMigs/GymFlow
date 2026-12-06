"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Plus,
  UserPlus,
} from "lucide-react";

import { getPlansAction } from "@/actions/plans";
import { logWalkInAction } from "@/actions/walkins";
import { ReceiptModal } from "@/components/shared/receipt-modal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/client/cn";
import { downloadReceiptPdf } from "@/lib/client/export-utils";
import { formatManilaDateTime, formatPhp } from "@/lib/date";
import type { PlanDTO, ReceiptDTO } from "@/types/contracts";

export interface QuickWalkInModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPlans?: PlanDTO[];
  onSuccess?: (result: { walkInId: string; receipt: ReceiptDTO }) => void;
}

export function QuickWalkInModal(props: QuickWalkInModalProps) {
  if (!props.open) return null;
  return <QuickWalkInModalInner {...props} />;
}

function QuickWalkInModalInner({
  open,
  onOpenChange,
  initialPlans,
  onSuccess,
}: QuickWalkInModalProps) {
  const router = useRouter();
  const pickDefaultPlan = React.useCallback((list: PlanDTO[]) => {
    if (list.length === 0) return "";
    const adult = list.find((p) => /adult/i.test(p.name));
    return (adult ?? list[0]).id;
  }, []);

  const [plans, setPlans] = React.useState<PlanDTO[]>(initialPlans ?? []);
  const [isLoadingPlans, setIsLoadingPlans] = React.useState(
    !initialPlans || initialPlans.length === 0
  );
  const [selectedPlanId, setSelectedPlanId] = React.useState<string>(() =>
    pickDefaultPlan(initialPlans ?? [])
  );
  const [guestName, setGuestName] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [completedReceipt, setCompletedReceipt] =
    React.useState<ReceiptDTO | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    void getPlansAction({ planType: "WALK_IN", activeOnly: true })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setPlans(res.data);
          setSelectedPlanId((prev) =>
            res.data.some((p) => p.id === prev)
              ? prev
              : pickDefaultPlan(res.data)
          );
        } else {
          setError(res.error);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Unable to load walk-in pricing plans.");
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPlans(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pickDefaultPlan]);

  function resetForm() {
    setGuestName("");
    setNotes("");
    setError(null);
    setCompletedReceipt(null);
    setSelectedPlanId((prev) => prev || pickDefaultPlan(plans));
  }

  function handleClose(nextOpen: boolean) {
    if (isSubmitting) return;
    if (!nextOpen) {
      resetForm();
    }
    onOpenChange(nextOpen);
  }

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlan || isSubmitting) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await logWalkInAction({
        planId: selectedPlan.id,
        guestName: guestName.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setCompletedReceipt(res.data.receipt);
      onSuccess?.(res.data);
      router.refresh();
    } catch {
      setError("Failed to log walk-in. Please check your connection and retry.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <Dialog open={open && !receiptModalOpen} onOpenChange={handleClose}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-emerald-600" />
              <span>{completedReceipt ? "Walk-In Recorded" : "Quick Walk-In Entry"}</span>
            </DialogTitle>
            <DialogDescription>
              {completedReceipt
                ? "Cash payment verified and official receipt generated."
                : "Select a walk-in rate and confirm cash payment."}
            </DialogDescription>
          </DialogHeader>

          {completedReceipt ? (
            <div className="space-y-4">
              <div className="rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4 text-emerald-950">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600 mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-bold uppercase tracking-wide text-emerald-900">
                      Cash Payment Confirmed
                    </p>
                    <p className="font-mono text-sm font-bold text-slate-900">
                      {completedReceipt.receiptNumber}
                    </p>
                    <p className="text-xs text-emerald-800 tabular-nums">
                      {completedReceipt.planNameSnapshot} &middot;{" "}
                      <span className="font-bold">
                        {formatPhp(completedReceipt.amount)}
                      </span>{" "}
                      &middot; {formatManilaDateTime(completedReceipt.paidAt)} PHT
                    </p>
                    <p className="text-xs text-emerald-800">
                      Guest: <span className="font-semibold">{completedReceipt.payerName}</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => downloadReceiptPdf(completedReceipt)}
                >
                  <Download className="h-4 w-4" />
                  Download PDF
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setReceiptModalOpen(true)}
                >
                  <FileText className="h-4 w-4" />
                  View / Print Receipt
                </Button>
              </div>

              <DialogFooter className="sm:justify-between border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => resetForm()}
                >
                  <Plus className="h-4 w-4" />
                  Log Another
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => handleClose(false)}
                >
                  Done
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-2">
                <Label>Select Walk-In Rate</Label>
                {isLoadingPlans && plans.length === 0 ? (
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading active walk-in rates…</span>
                  </div>
                ) : plans.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    No active Walk-In plans found. Activate a Walk-In plan in
                    Plans &amp; Pricing first.
                  </div>
                ) : (
                  <div
                    role="radiogroup"
                    aria-label="Walk-in rate"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                  >
                    {plans.map((plan) => {
                      const selected = plan.id === selectedPlanId;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setSelectedPlanId(plan.id)}
                          className={cn(
                            "flex min-h-[76px] flex-col items-start justify-between rounded-xl border-2 p-3.5 text-left transition-colors cursor-pointer",
                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2",
                            selected
                              ? "border-emerald-600 bg-emerald-50 text-slate-900"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                          )}
                        >
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                            {plan.name}
                          </span>
                          <span className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
                            {formatPhp(plan.price)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="walkin-guest-name">Guest Name (Optional)</Label>
                <Input
                  id="walkin-guest-name"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Mark Santos (optional)"
                  maxLength={120}
                  disabled={isSubmitting}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="walkin-notes">Notes (Optional)</Label>
                <Input
                  id="walkin-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional front-desk note…"
                  maxLength={500}
                  disabled={isSubmitting}
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Payment Method
                  </p>
                  <p className="text-sm font-semibold text-slate-800">
                    CASH (Full Payment)
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Total Due
                  </p>
                  <p className="text-lg font-extrabold tabular-nums text-emerald-700">
                    {selectedPlan ? formatPhp(selectedPlan.price) : "₱0.00"}
                  </p>
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleClose(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={isSubmitting || !selectedPlan}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Recording…</span>
                    </>
                  ) : (
                    <span>Confirm Cash &amp; Log Walk-In</span>
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ReceiptModal
        open={receiptModalOpen}
        onOpenChange={(nextOpen) => {
          setReceiptModalOpen(nextOpen);
        }}
        receipt={completedReceipt}
      />
    </>
  );
}
