"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CalendarCheck,
  QrCode,
  Receipt,
  User,
} from "lucide-react";

import { LogoutButton } from "@/components/shared/logout-button";
import { cn } from "@/lib/client/cn";

interface MemberShellProps {
  gymName: string;
  gymId: string;
  unreadCount: number;
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { href: "/member", label: "My ID", icon: QrCode },
  { href: "/member/attendance", label: "Visits", icon: CalendarCheck },
  { href: "/member/payments", label: "Receipts", icon: Receipt },
  { href: "/member/notifications", label: "Alerts", icon: Bell },
  { href: "/member/profile", label: "Profile", icon: User },
] as const;

export function MemberShell({
  gymName,
  gymId,
  unreadCount,
  children,
}: MemberShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/95 backdrop-blur print:hidden">
        <div className="mx-auto flex h-full max-w-xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-xs font-extrabold text-white">
              GF
            </div>
            <span className="truncate text-sm font-bold text-slate-900">
              {gymName}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-700">
              {gymId}
            </span>
            <Link
              href="/member/notifications"
              aria-label="Notifications"
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-2.5 w-2.5 rounded-full bg-red-600 ring-2 ring-white" />
              )}
            </Link>
            <div className="hidden sm:block">
              <LogoutButton variant="ghost" size="sm" />
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-5 pb-24 print:max-w-none print:p-0">
        {children}
      </main>

      <nav
        aria-label="Member navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-5 border-t border-slate-200 bg-white print:hidden"
      >
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active =
            href === "/member"
              ? pathname === "/member"
              : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                active
                  ? "text-emerald-700 font-semibold"
                  : "text-slate-500 hover:text-slate-900"
              )}
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {href === "/member/notifications" && unreadCount > 0 && (
                  <span className="absolute -right-2 -top-1 inline-flex min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4 text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </div>
              <span>{label}</span>
              {active && (
                <span className="absolute top-0 h-0.5 w-10 rounded-b bg-emerald-600" />
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
