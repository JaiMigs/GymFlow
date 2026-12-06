import * as React from "react";
import { cn } from "@/lib/client/cn";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          "flex min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 transition-colors",
          "placeholder:text-slate-400",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 focus-visible:border-emerald-600",
          "disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500",
          "read-only:bg-slate-100 read-only:text-slate-700",
          className
        )}
        {...props}
      />
    );
  }
);

Input.displayName = "Input";
