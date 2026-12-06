"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Dumbbell,
  LayoutDashboard,
  Menu,
  Plus,
  QrCode,
  Receipt,
  Settings,
  ShieldCheck,
  Tags,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

import { QuickWalkInModal } from "@/components/admin/quick-walkin-modal";
import { LogoutButton } from "@/components/shared/logout-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/client/cn";

export interface AdminShellProps {
  gymName: string;
  unreadCount: number;
  username?: string;
  children: React.ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Operations",
    items: [
      {
        href: "/admin",
        label: "Dashboard",
        icon: LayoutDashboard,
        exact: true,
      },
      {
        href: "/admin/check-in",
        label: "Check-In Station",
        icon: QrCode,
      },
      {
        href: "/admin/walk-ins",
        label: "Quick Walk-In",
        icon: UserPlus,
      },
      {
        href: "/admin/members",
        label: "Members",
        icon: Users,
      },
    ],
  },
  {
    title: "Finance & Plans",
    items: [
      {
        href: "/admin/plans",
        label: "Plans & Pricing",
        icon: Tags,
      },
      {
        href: "/admin/payments",
        label: "Payments & Receipts",
        icon: Receipt,
      },
      {
        href: "/admin/reports",
        label: "Reports & Analytics",
        icon: BarChart3,
      },
    ],
  },
  {
    title: "System",
    items: [
      {
        href: "/admin/notifications",
        label: "Notifications",
        icon: Bell,
      },
      {
        href: "/admin/audit-logs",
        label: "Audit Logs",
        icon: ShieldCheck,
      },
      {
        href: "/admin/settings",
        label: "Settings & Backups",
        icon: Settings,
      },
    ],
  },
];

function getPageTitle(pathname: string): string {
  if (pathname === "/admin") return "Dashboard";
  if (pathname.startsWith("/admin/check-in")) return "Check-In Station";
  if (pathname.startsWith("/admin/walk-ins")) return "Walk-In Visits";
  if (pathname.startsWith("/admin/members/")) return "Member Profile";
  if (pathname.startsWith("/admin/members")) return "Members Directory";
  if (pathname.startsWith("/admin/plans")) return "Plans & Pricing";
  if (pathname.startsWith("/admin/payments")) return "Payments & Receipts";
  if (pathname.startsWith("/admin/reports")) return "Reports & Analytics";
  if (pathname.startsWith("/admin/notifications")) return "Notifications";
  if (pathname.startsWith("/admin/audit-logs")) return "Audit Logs";
  if (pathname.startsWith("/admin/settings")) return "Settings & Backups";
  return "Admin Portal";
}

export function AdminShell({
  gymName,
  unreadCount,
  username,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const [drawerOpenPath, setDrawerOpenPath] = React.useState<string | null>(
    null
  );
  const [walkInModalOpen, setWalkInModalOpen] = React.useState(false);

  const drawerOpen = drawerOpenPath === pathname;
  const setDrawerOpen = React.useCallback(
    (open: boolean) => {
      setDrawerOpenPath(open ? pathname : null);
    },
    [pathname]
  );

  React.useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpenPath(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerOpen]);

  const pageTitle = getPageTitle(pathname);

  const renderNavContent = (isMobile = false) => (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between gap-2 border-b border-slate-800 px-4">
        <Link
          href="/admin"
          className="flex items-center gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-lg"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs">
            <Dumbbell className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-white">
              {gymName}
            </p>
            <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-400">
              Admin Console
            </p>
          </div>
        </Link>

        {isMobile && (
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Navigation groups */}
      <nav
        aria-label="Admin sidebar navigation"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-6"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="space-y-1.5">
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.title}
            </p>
            <ul className="space-y-1">
              {group.items.map(({ href, label, icon: Icon, exact }) => {
                const isActive = exact
                  ? pathname === href
                  : pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={() => {
                        if (isMobile) setDrawerOpen(false);
                      }}
                      className={cn(
                        "flex min-h-[44px] items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                        isActive
                          ? "bg-slate-800 text-white border-l-4 border-emerald-500 pl-2 font-semibold"
                          : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                      )}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon
                          aria-hidden="true"
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isActive ? "text-emerald-400" : "text-slate-400"
                          )}
                        />
                        <span className="truncate">{label}</span>
                      </span>
                      {href === "/admin/notifications" && unreadCount > 0 && (
                        <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold leading-none text-white tabular-nums">
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer operator badge */}
      <div className="border-t border-slate-800 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {username ?? "admin"}
            </p>
            <p className="text-[11px] text-slate-400">Super Admin · PHT</p>
          </div>
          <LogoutButton
            variant="ghost"
            size="sm"
            label="Out"
            className="text-slate-300 hover:bg-slate-800 hover:text-white"
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col print:hidden">
        {renderNavContent(false)}
      </aside>

      {/* Mobile / Tablet Slide-over Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation drawer"
          className="fixed inset-0 z-50 flex lg:hidden print:hidden"
        >
          <div
            aria-hidden="true"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl overscroll-contain">
            {renderNavContent(true)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="lg:pl-64 flex min-h-screen flex-col print:pl-0">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-20 h-16 border-b border-slate-200 bg-white/95 backdrop-blur print:hidden">
          <div className="flex h-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 cursor-pointer"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <p className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                  {pageTitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setWalkInModalOpen(true)}
                className="min-h-[40px] px-2.5 sm:px-3"
              >
                <Plus className="h-4 w-4 text-emerald-600" />
                <span className="hidden sm:inline">Walk-In</span>
              </Button>

              <Link
                href="/admin/check-in"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 active:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 whitespace-nowrap"
              >
                <QrCode className="h-4 w-4 shrink-0" />
                <span>Check-In</span>
              </Link>

              <Link
                href="/admin/notifications"
                aria-label={`Notifications (${unreadCount} unread)`}
                className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-4 text-white ring-2 ring-white tabular-nums">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </Link>

              <div className="hidden md:block">
                <LogoutButton variant="ghost" size="sm" />
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 print:max-w-none print:p-0">
          {children}
        </main>
      </div>

      <QuickWalkInModal
        open={walkInModalOpen}
        onOpenChange={setWalkInModalOpen}
      />
    </div>
  );
}
