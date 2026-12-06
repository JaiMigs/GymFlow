"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Bell,
  CalendarPlus,
  CheckCheck,
  Clock,
  PlayCircle,
  Snowflake,
  XCircle,
} from "lucide-react";

import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/actions/notifications";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/client/cn";
import { formatManilaDateTime } from "@/lib/date";
import type { NotificationDTO, NotificationType } from "@/types/contracts";

export interface NotificationsViewProps {
  items: NotificationDTO[];
  unreadCount: number;
}

const NOTIF_META: Record<
  NotificationType,
  { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  EXPIRING_SOON: {
    label: "Expiring Soon",
    icon: Clock,
    tone: "bg-amber-100 text-amber-800",
  },
  EXPIRED: {
    label: "Expired",
    icon: XCircle,
    tone: "bg-red-100 text-red-700",
  },
  RENEWED: {
    label: "Renewed",
    icon: CalendarPlus,
    tone: "bg-emerald-100 text-emerald-700",
  },
  FROZEN: {
    label: "Frozen",
    icon: Snowflake,
    tone: "bg-amber-100 text-amber-900",
  },
  RESUMED: {
    label: "Resumed",
    icon: PlayCircle,
    tone: "bg-emerald-100 text-emerald-700",
  },
};

export function NotificationsView({
  items,
  unreadCount,
}: NotificationsViewProps) {
  const router = useRouter();
  const [filter, setFilter] = React.useState<"all" | "unread">("all");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [markingAll, setMarkingAll] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const visibleItems =
    filter === "unread" ? items.filter((i) => !i.isRead) : items;

  async function handleMarkRead(id: string) {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    try {
      const res = await markNotificationReadAction(id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
    } catch {
      setError("Failed to mark notification as read.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setError(null);
    try {
      const res = await markAllNotificationsReadAction();
      if (!res.ok) {
        setError(res.error);
        return;
      }
      router.refresh();
    } catch {
      setError("Failed to mark all notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Notifications
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            {unreadCount} unread alert{unreadCount === 1 ? "" : "s"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer",
                filter === "all"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("unread")}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer",
                filter === "unread"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              Unread ({unreadCount})
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            disabled={markingAll || unreadCount === 0}
            onClick={handleMarkAllRead}
          >
            <CheckCheck className="h-4 w-4 text-emerald-600" />
            <span>{markingAll ? "Marking…" : "Mark All Read"}</span>
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {visibleItems.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Bell className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              {filter === "unread"
                ? "All caught up — no unread alerts"
                : "No notifications yet"}
            </h2>
            <p className="text-sm text-slate-500">
              Alerts for expiring and expired memberships appear here
              automatically.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => {
            const meta = NOTIF_META[item.type] ?? NOTIF_META.EXPIRING_SOON;
            const Icon = meta.icon;
            return (
              <Card
                key={item.id}
                className={cn(
                  !item.isRead && "border-emerald-300 bg-emerald-50/30"
                )}
              >
                <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                        meta.tone
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {!item.isRead && (
                          <span
                            aria-label="Unread"
                            className="h-2.5 w-2.5 rounded-full bg-red-600 shrink-0"
                          />
                        )}
                        <h2 className="text-sm font-bold text-slate-900">
                          {item.title}
                        </h2>
                        <Badge
                          variant={
                            item.type === "EXPIRED"
                              ? "red"
                              : item.type === "EXPIRING_SOON" ||
                                  item.type === "FROZEN"
                                ? "amber"
                                : "emerald"
                          }
                        >
                          {meta.label}
                        </Badge>
                      </div>
                      <p className="text-sm text-slate-700 leading-relaxed">
                        {item.message}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {formatManilaDateTime(item.createdAt)} PHT
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.relatedMemberId && (
                      <Link
                        href={`/admin/members/${item.relatedMemberId}`}
                        className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        View Member
                      </Link>
                    )}
                    {!item.isRead && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyId === item.id}
                        onClick={() => handleMarkRead(item.id)}
                      >
                        {busyId === item.id ? "Marking…" : "Mark Read"}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
