"use client";

import * as React from "react";
import { Printer, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { MemberAvatar } from "@/components/shared/member-avatar";
import {
  StatusBadge,
  type DisplayStatus,
} from "@/components/shared/status-badge";
import { cn } from "@/lib/client/cn";

export interface QrCodeCardProps {
  gymId: string;
  fullName: string;
  photoUrl?: string | null;
  status: DisplayStatus;
  gymName?: string;
  planName?: string | null;
  subtitle?: string;
  qrSize?: number;
  showPrintButton?: boolean;
  className?: string;
}

export function QrCodeCard({
  gymId,
  fullName,
  photoUrl,
  status,
  gymName = "GymFlow Fitness",
  planName,
  subtitle = "Show this QR code at the front desk scanner.",
  qrSize = 200,
  showPrintButton = false,
  className,
}: QrCodeCardProps) {
  return (
    <div
      className={cn(
        "w-full max-w-sm mx-auto rounded-2xl shadow-sm overflow-hidden print:shadow-none print:border print:border-slate-300",
        className
      )}
    >
      {/* High-contrast dark athletic card header */}
      <div className="bg-slate-900 text-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <QrCode className="h-4 w-4 text-emerald-400 shrink-0" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 truncate">
              {gymName}
            </span>
          </div>
          <span className="text-[11px] font-medium uppercase tracking-widest text-slate-400 shrink-0">
            Member ID
          </span>
        </div>

        <div className="flex items-center gap-3.5">
          <MemberAvatar
            fullName={fullName}
            photoUrl={photoUrl}
            size="lg"
            className="ring-2 ring-emerald-400 border-0 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <h3 className="text-base sm:text-lg font-bold text-white truncate">
              {fullName}
            </h3>
            <p className="font-mono text-sm font-semibold text-emerald-400 tracking-wide">
              {gymId}
            </p>
            {planName && (
              <p className="text-xs text-slate-300 truncate mt-0.5">
                {planName}
              </p>
            )}
          </div>
          <div className="shrink-0">
            <StatusBadge status={status} />
          </div>
        </div>
      </div>

      {/* Crisp pure-white QR quiet zone for reliable optical scanning */}
      <div className="bg-white p-6 rounded-b-2xl border border-t-0 border-slate-200 flex flex-col items-center text-center">
        <div className="rounded-xl bg-white p-3 border border-slate-200 shadow-2xs">
          <QRCodeSVG
            value={gymId}
            size={qrSize}
            level="M"
            includeMargin={true}
            bgColor="#FFFFFF"
            fgColor="#0F172A"
            title={`Gym ID QR Code for ${gymId}`}
          />
        </div>

        <p className="mt-3 font-mono text-xs font-semibold tracking-widest text-slate-700 bg-slate-100 px-3 py-1 rounded-md">
          {gymId}
        </p>

        <p className="mt-2.5 text-xs text-slate-500 max-w-[260px] leading-relaxed">
          {subtitle}
        </p>

        {showPrintButton && (
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => window.print()}
            className="mt-4 w-full print:hidden"
          >
            <Printer className="h-4 w-4" />
            Print Member QR Card
          </Button>
        )}
      </div>
    </div>
  );
}
