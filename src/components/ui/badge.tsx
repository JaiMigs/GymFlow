import * as React from "react";
import { cn } from "@/lib/client/cn";

export type BadgeVariant =
  | "default"
  | "emerald"
  | "amber"
  | "red"
  | "slate";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  default: "bg-slate-100 text-slate-800 border-slate-300",
  emerald: "bg-emerald-100 text-emerald-800 border-emerald-300",
  amber: "bg-amber-100 text-amber-800 border-amber-300",
  red: "bg-red-100 text-red-800 border-red-300",
  slate: "bg-slate-200 text-slate-700 border-slate-300",
};

export function Badge({
  className,
  variant = "default",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide uppercase border",
        BADGE_VARIANTS[variant],
        className
      )}
      {...props}
    />
  );
}
