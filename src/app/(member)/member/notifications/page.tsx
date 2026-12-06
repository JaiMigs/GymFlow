"use client";

import * as React from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Clock,
  RefreshCw,
  Snowflake,
} from "lucide-react";

import {
  getNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/actions/notifications";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatManilaDateTime } from "@/lib/date";
import type { NotificationDTO, NotificationType } from "@/types/contracts";

function NotificationIcon({ type }: { type: NotificationType }) {
  switch (type) {
    case "EXPIRING_SOON":
      return <Clock className="h-4 w-4 text-amber-600" />;
    case "EXPIRED":
      return <AlertTriangle className="h-4 w-4 text-red-600" />;
    case "FROZEN":
      return <Snowflake className="h-4 w-4 text-amber-600" />;
    case "RENEWED":
    case "RESUMED":
    default:
      return <RefreshCw className="h-4 w-4 text-emerald-600" />;
  }
}

export default function MemberNotificationsPage() {
  const [items, setItems] = React.useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      const res = await getNotificationsAction(50);
      if (cancelled) return;
      if (res.ok) {
        setItems(res.data.items);
        setUnreadCount(res.data.unreadCount);
      }
      setLoading(false);
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleMarkRead(id: string) {
    const res = await markNotificationReadAction(id);
    if (res.ok) {
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, isRead: true } : item))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    }
  }

  async function handleMarkAllRead() {
    setBusy(true);
    const res = await markAllNotificationsReadAction();
    if (res.ok) {
      setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Notifications
          </h1>
          <p className="text-sm text-slate-600">
            Membership updates, expiry reminders, and freeze alerts.
          </p>
        </div>

        {unreadCount > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleMarkAllRead()}
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        )}
      </div>

      {loading ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-slate-500">
            Loading notifications...
          </CardContent>
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Bell className="h-8 w-8 text-slate-300" />
            <p className="text-sm font-medium text-slate-600">
              You have no notifications yet.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <Card
              key={item.id}
              className={
                item.isRead
                  ? "bg-white"
                  : "border-emerald-300 bg-emerald-50/40"
              }
            >
              <CardContent className="flex items-start gap-3 p-4">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200">
                  <NotificationIcon type={item.type} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {!item.isRead && (
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-emerald-600" />
                      )}
                      {item.title}
                    </p>
                    <span className="shrink-0 text-[11px] tabular-nums text-slate-500">
                      {formatManilaDateTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    {item.message}
                  </p>
                  {!item.isRead && (
                    <div className="mt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-xs text-emerald-700"
                        onClick={() => void handleMarkRead(item.id)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Mark Read
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
