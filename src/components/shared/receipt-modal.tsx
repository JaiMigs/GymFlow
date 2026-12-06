"use client";

import * as React from "react";
import { Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { downloadReceiptPdf } from "@/lib/client/export-utils";
import { cn } from "@/lib/client/cn";
import { formatManilaDateTime, formatPhp } from "@/lib/date";
import type { ReceiptDTO } from "@/types/contracts";

export interface ReceiptPaperProps {
  receipt: ReceiptDTO;
  className?: string;
}

/**
 * 380px compact thermal/official payment receipt card matching design spec §3.6.
 */
export function ReceiptPaper({ receipt, className }: ReceiptPaperProps) {
  const isVoided = receipt.status === "VOIDED";

  return (
    <div
      className={cn(
        "relative w-full max-w-[380px] mx-auto bg-white border border-slate-200 rounded-xl p-6 font-sans text-slate-900 shadow-xs overflow-hidden",
        "print:border-slate-300 print:shadow-none",
        className
      )}
    >
      {/* Prominent diagonal watermark when voided */}
      {isVoided && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span className="-rotate-12 rounded-lg border-4 border-red-500/35 px-4 py-1 text-4xl font-black uppercase tracking-widest text-red-600/20 select-none">
            VOIDED
          </span>
        </div>
      )}

      {/* Gym Header */}
      <div className="text-center pb-4 border-b border-dashed border-slate-300">
        <h3 className="text-base font-extrabold uppercase tracking-wider text-slate-900">
          {receipt.gymName}
        </h3>
        {receipt.gymAddress && (
          <p className="text-xs text-slate-600 mt-1 leading-snug">
            {receipt.gymAddress}
          </p>
        )}
        {receipt.gymContact && (
          <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
            {receipt.gymContact}
          </p>
        )}
      </div>

      {/* Receipt Metadata */}
      <div className="py-4 border-b border-dashed border-slate-300 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Official Payment Receipt
          </span>
          <StatusBadge status={receipt.status} />
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">Receipt #</span>
          <span className="font-mono font-semibold text-slate-900">
            {receipt.receiptNumber}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500">Date / Time</span>
          <span className="text-slate-700 tabular-nums text-right">
            {formatManilaDateTime(receipt.paidAt)} PHT
          </span>
        </div>
      </div>

      {/* Customer Details */}
      <div className="py-4 border-b border-dashed border-slate-300 space-y-1.5 text-sm">
        <div className="flex items-start justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 pt-0.5">
            Customer
          </span>
          <span className="font-semibold text-slate-900 text-right">
            {receipt.payerName}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Gym ID
          </span>
          <span className="font-mono text-xs font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
            {receipt.gymId ?? "Walk-In"}
          </span>
        </div>
      </div>

      {/* Line Item */}
      <div className="py-4 border-b border-dashed border-slate-300 space-y-2">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <span>Description</span>
          <span>Amount</span>
        </div>
        <div className="flex items-start justify-between gap-3 text-sm">
          <span className="text-slate-800 font-medium">
            {receipt.planNameSnapshot}
          </span>
          <span
            className={cn(
              "font-semibold tabular-nums shrink-0",
              isVoided ? "text-red-600 line-through" : "text-slate-900"
            )}
          >
            {formatPhp(receipt.amount)}
          </span>
        </div>
      </div>

      {/* Total Paid */}
      <div className="py-4 border-b border-dashed border-slate-300 flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
          Total Paid ({receipt.paymentMethod})
        </span>
        <span
          className={cn(
            "text-lg font-extrabold tabular-nums",
            isVoided ? "text-red-600 line-through" : "text-emerald-700"
          )}
        >
          {formatPhp(receipt.amount)}
        </span>
      </div>

      {/* Void Details Box */}
      {isVoided && (
        <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 space-y-1">
          <p className="font-bold uppercase tracking-wider text-red-800">
            Voided Payment Notice
          </p>
          {receipt.voidedAt && (
            <p className="tabular-nums">
              <span className="font-semibold">Voided At:</span>{" "}
              {formatManilaDateTime(receipt.voidedAt)} PHT
            </p>
          )}
          {receipt.voidReason && (
            <p>
              <span className="font-semibold">Reason:</span> {receipt.voidReason}
            </p>
          )}
        </div>
      )}

      {/* Footer Note */}
      <div className="pt-4 text-center text-[11px] text-slate-500 space-y-1">
        <p>* Full cash payment. Non-refundable. *</p>
        <p className="text-[10px] text-slate-400">
          Generated via GymFlow Management System
        </p>
      </div>
    </div>
  );
}

export interface ReceiptModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  receipt: ReceiptDTO | null;
}

export function ReceiptModal({
  open,
  onOpenChange,
  receipt,
}: ReceiptModalProps) {
  if (!receipt) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[440px]">
        <DialogHeader className="print:hidden">
          <DialogTitle>Payment Receipt</DialogTitle>
        </DialogHeader>

        <ReceiptPaper receipt={receipt} />

        <DialogFooter className="sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => downloadReceiptPdf(receipt)}
            className="w-full sm:w-auto flex-1"
          >
            <Download className="h-4 w-4" />
            Download PDF
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => window.print()}
            className="w-full sm:w-auto flex-1"
          >
            <Printer className="h-4 w-4" />
            Print Receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
