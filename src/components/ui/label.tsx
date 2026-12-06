import * as React from "react";
import { cn } from "@/lib/client/cn";

export type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement>;

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, ...props }, ref) => {
    return (
      <label
        ref={ref}
        className={cn(
          "inline-block text-xs font-semibold uppercase tracking-wider text-slate-600 select-none",
          className
        )}
        {...props}
      />
    );
  }
);

Label.displayName = "Label";
