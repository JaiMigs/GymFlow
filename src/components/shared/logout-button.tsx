"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";

export interface LogoutButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  label?: string;
  className?: string;
}

export function LogoutButton({
  variant = "outline",
  size = "md",
  label = "Sign Out",
  className,
}: LogoutButtonProps) {
  const router = useRouter();
  const [isPending, setIsPending] = React.useState(false);

  async function handleLogout() {
    if (isPending) return;
    setIsPending(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
    } catch {
      // Even if network fails, clear client view by navigating to /login
    } finally {
      router.replace("/login");
      router.refresh();
      setIsPending(false);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={handleLogout}
      disabled={isPending}
      className={className}
    >
      <LogOut className="h-4 w-4 shrink-0" />
      <span>{isPending ? "Signing out..." : label}</span>
    </Button>
  );
}
