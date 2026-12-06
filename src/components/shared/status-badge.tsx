import * as React from "react";
import {
  Archive,
  BadgeCheck,
  Ban,
  CheckCircle2,
  Clock,
  Snowflake,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/client/cn";
import type {
  MemberListItemDTO,
  MemberStatus,
  MembershipStatus,
  PaymentStatus,
} from "@/types/contracts";

export type DisplayStatus =
  | MemberStatus
  | MembershipStatus
  | PaymentStatus
  | "EXPIRING_SOON";

interface StatusConfig {
  label: string;
  classes: string;
  Icon: LucideIcon;
}

const STATUS_MAP: Record<DisplayStatus, StatusConfig> = {
  ACTIVE: {
    label: "ACTIVE",
    classes: "bg-emerald-100 text-emerald-800 border-emerald-300",
    Icon: CheckCircle2,
  },
  EXPIRING_SOON: {
    label: "EXPIRING SOON",
    classes: "bg-amber-100 text-amber-800 border-amber-300",
    Icon: Clock,
  },
  EXPIRED: {
    label: "EXPIRED",
    classes: "bg-red-100 text-red-800 border-red-300",
    Icon: XCircle,
  },
  FROZEN: {
    label: "FROZEN",
    classes: "bg-amber-100 text-amber-900 border-amber-400",
    Icon: Snowflake,
  },
  INACTIVE: {
    label: "INACTIVE",
    classes: "bg-slate-200 text-slate-700 border-slate-300",
    Icon: Archive,
  },
  PAID: {
    label: "PAID",
    classes: "bg-emerald-100 text-emerald-800 border-emerald-300",
    Icon: BadgeCheck,
  },
  VOIDED: {
    label: "VOIDED",
    classes: "bg-red-100 text-red-800 border-red-300 line-through",
    Icon: Ban,
  },
  CANCELLED: {
    label: "CANCELLED",
    classes: "bg-slate-200 text-slate-700 border-slate-300",
    Icon: XCircle,
  },
};

/**
 * Resolves the effective display status for a member, promoting ACTIVE to EXPIRING_SOON
 * when currentMembership.isExpiringSoon is true.
 */
export function resolveMemberDisplayStatus(
  member: Pick<MemberListItemDTO, "status" | "currentMembership">
): DisplayStatus {
  if (
    member.status === "ACTIVE" &&
    member.currentMembership?.isExpiringSoon
  ) {
    return "EXPIRING_SOON";
  }
  return member.status;
}

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: DisplayStatus;
  labelOverride?: string;
}

export function StatusBadge({
  status,
  labelOverride,
  className,
  ...props
}: StatusBadgeProps) {
  const config = STATUS_MAP[status] ?? STATUS_MAP.INACTIVE;
  const Icon = config.Icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide uppercase border whitespace-nowrap",
        config.classes,
        className
      )}
      {...props}
    >
      <Icon aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
      <span>{labelOverride ?? config.label}</span>
    </span>
  );
}
