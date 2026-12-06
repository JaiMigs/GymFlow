"use client";

import * as React from "react";
import { CalendarCheck, QrCode, UserCheck } from "lucide-react";

import { getMemberAttendanceAction } from "@/actions/portal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatManilaDateTime } from "@/lib/date";
import type { CheckInMethod } from "@/types/contracts";

interface AttendanceItem {
  id: string;
  checkInMethod: CheckInMethod;
  checkedInAt: string;
}

export default function MemberAttendancePage() {
  const [items, setItems] = React.useState<AttendanceItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const pageSize = 20;

  const fetchPage = React.useCallback(async (targetPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);

    const res = await getMemberAttendanceAction({ page: targetPage, pageSize });
    if (!res.ok) {
      setError(res.error);
    } else {
      setItems((prev) => (append ? [...prev, ...res.data.items] : res.data.items));
      setTotal(res.data.total);
      setPage(targetPage);
    }

    setLoading(false);
    setLoadingMore(false);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      const res = await getMemberAttendanceAction({ page: 1, pageSize });
      if (cancelled) return;
      if (!res.ok) {
        setError(res.error);
      } else {
        setItems(res.data.items);
        setTotal(res.data.total);
        setPage(1);
      }
      setLoading(false);
    }
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Attendance History
          </h1>
          <p className="text-sm text-slate-600">
            Your gym check-in log (Asia/Manila time).
          </p>
        </div>
        <div className="rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Visits
          </p>
          <p className="text-lg font-extrabold tabular-nums text-emerald-700">
            {total}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarCheck className="h-4 w-4 text-emerald-600" />
            Check-In Logs
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Loading check-in history...
            </p>
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No gym check-ins recorded yet. Show your QR code at the front desk to check in!
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                      {item.checkInMethod === "QR" ? (
                        <QrCode className="h-4 w-4" />
                      ) : (
                        <UserCheck className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-semibold tabular-nums text-slate-900">
                        {formatManilaDateTime(item.checkedInAt)}
                      </p>
                      <p className="text-xs text-slate-500">Checked in</p>
                    </div>
                  </div>
                  <Badge variant="default" className="font-mono">
                    {item.checkInMethod}
                  </Badge>
                </li>
              ))}
            </ul>
          )}

          {items.length < total && (
            <div className="mt-4 pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={loadingMore}
                onClick={() => void fetchPage(page + 1, true)}
              >
                {loadingMore ? "Loading..." : `Load More (${items.length} of ${total})`}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
