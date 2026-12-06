"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/client/cn";

interface DialogContextValue {
  open: boolean;
  onClose: () => void;
  titleId: string;
  descriptionId: string;
  preventDismiss: boolean;
}

const DialogContext = React.createContext<DialogContextValue | null>(null);

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * When true, disables backdrop-click and Escape key dismissal (e.g., for one-time password display).
   */
  preventDismiss?: boolean;
  children: React.ReactNode;
}

export function Dialog({
  open,
  onOpenChange,
  preventDismiss = false,
  children,
}: DialogProps) {
  const titleId = React.useId();
  const descriptionId = React.useId();

  const onClose = React.useCallback(() => {
    if (!preventDismiss) {
      onOpenChange(false);
    }
  }, [onOpenChange, preventDismiss]);

  React.useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !preventDismiss) {
        event.preventDefault();
        onOpenChange(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, preventDismiss, onOpenChange]);

  if (!open) return null;

  return (
    <DialogContext.Provider
      value={{ open, onClose, titleId, descriptionId, preventDismiss }}
    >
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto print:static print:p-0 print:block">
        <div
          aria-hidden="true"
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-[1px] transition-opacity print:hidden"
        />
        {children}
      </div>
    </DialogContext.Provider>
  );
}

export interface DialogContentProps
  extends React.HTMLAttributes<HTMLDivElement> {
  hideCloseButton?: boolean;
  onExplicitClose?: () => void;
}

export const DialogContent = React.forwardRef<HTMLDivElement, DialogContentProps>(
  ({ className, children, hideCloseButton = false, onExplicitClose, ...props }, ref) => {
    const ctx = React.useContext(DialogContext);
    const localRef = React.useRef<HTMLDivElement | null>(null);

    React.useImperativeHandle(ref, () => localRef.current as HTMLDivElement);

    React.useEffect(() => {
      const previouslyFocused = document.activeElement as HTMLElement | null;
      localRef.current?.focus();
      return () => {
        previouslyFocused?.focus?.();
      };
    }, []);

    const handleCloseClick = () => {
      if (onExplicitClose) {
        onExplicitClose();
      } else {
        ctx?.onClose();
      }
    };

    return (
      <div
        ref={localRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={ctx?.titleId}
        aria-describedby={ctx?.descriptionId}
        tabIndex={-1}
        className={cn(
          "relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl outline-none",
          "max-h-[90vh] overflow-y-auto print:max-h-none print:overflow-visible print:shadow-none print:border-0 print:p-0",
          className
        )}
        {...props}
      >
        {!hideCloseButton && !ctx?.preventDismiss && (
          <button
            type="button"
            onClick={handleCloseClick}
            aria-label="Close dialog"
            className="absolute right-3 top-3 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 print:hidden cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
        {children}
      </div>
    );
  }
);

DialogContent.displayName = "DialogContent";

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col gap-1.5 pr-10 pb-4", className)}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  const ctx = React.useContext(DialogContext);
  return (
    <h2
      id={ctx?.titleId}
      className={cn(
        "text-lg sm:text-xl font-bold tracking-tight text-slate-900",
        className
      )}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  const ctx = React.useContext(DialogContext);
  return (
    <p
      id={ctx?.descriptionId}
      className={cn("text-sm text-slate-600 leading-relaxed", className)}
      {...props}
    />
  );
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-5 print:hidden",
        className
      )}
      {...props}
    />
  );
}
