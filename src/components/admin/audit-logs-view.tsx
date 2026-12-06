"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ShieldCheck,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableWrapper,
} from "@/components/ui/table";
import { formatManilaDateTime } from "@/lib/date";
import {
  AUDIT_ACTIONS,
  type AuditAction,
  type AuditLogItemDTO,
} from "@/types/contracts";

export interface AuditLogsViewProps {
  items: AuditLogItemDTO[];
  total: number;
  actionFilter: AuditAction | "ALL";
  fromYmd: string;
  toYmd: string;
  page: number;
  pageSize: number;
}

export function AuditLogsView({
  items,
  total,
  actionFilter,
  fromYmd,
  toYmd,
  page,
  pageSize,
}: AuditLogsViewProps) {
  const router = useRouter();
  const [selectedAction, setSelectedAction] = React.useState<
    AuditAction | "ALL"
  >(actionFilter);
  const [fromInput, setFromInput] = React.useState(fromYmd);
  const [toInput, setToInput] = React.useState(toYmd);
  const [expandedIds, setExpandedIds] = React.useState<Set<string>>(
    () => new Set()
  );

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function applyFilters(overrides?: { page?: number }) {
    const params = new URLSearchParams();
    if (selectedAction !== "ALL") params.set("action", selectedAction);
    if (fromInput) params.set("from", fromInput);
    if (toInput) params.set("to", toInput);
    const pg = overrides?.page ?? 1;
    if (pg > 1) params.set("page", String(pg));

    const qs = params.toString();
    router.push(qs ? `/admin/audit-logs?${qs}` : "/admin/audit-logs");
  }

  function toggleExpanded(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Audit Trail
        </h1>
        <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
          {total} immutable accountability{" "}
          {total === 1 ? "entry" : "entries"} (read-only)
        </p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters({ page: 1 });
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
          >
            <div className="lg:col-span-4 space-y-1">
              <Label htmlFor="audit-action">Action Type</Label>
              <Select
                id="audit-action"
                value={selectedAction}
                onChange={(e) =>
                  setSelectedAction(e.target.value as AuditAction | "ALL")
                }
              >
                <option value="ALL">All Actions</option>
                {AUDIT_ACTIONS.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-3 space-y-1">
              <Label htmlFor="audit-from">From (PHT)</Label>
              <Input
                id="audit-from"
                type="date"
                value={fromInput}
                onChange={(e) => setFromInput(e.target.value)}
              />
            </div>

            <div className="lg:col-span-3 space-y-1">
              <Label htmlFor="audit-to">To (PHT)</Label>
              <Input
                id="audit-to"
                type="date"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
              />
            </div>

            <div className="lg:col-span-2 flex gap-2">
              <Button type="submit" variant="secondary" className="flex-1">
                Filter
              </Button>
              {(actionFilter !== "ALL" || fromYmd || toYmd) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => router.push("/admin/audit-logs")}
                >
                  Reset
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Read-only Table */}
      {items.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              No audit log entries found
            </h2>
            <p className="text-sm text-slate-500">
              Try clearing or adjusting your action type or date range filters.
            </p>
          </CardContent>
        </Card>
      ) : (
        <TableWrapper>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Timestamp (PHT)</TableHead>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead className="text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((log) => {
                const isExpanded = expandedIds.has(log.id);
                return (
                  <React.Fragment key={log.id}>
                    <TableRow>
                      <TableCell className="tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatManilaDateTime(log.createdAt)} PHT
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold text-slate-900">
                        {log.actorUsername}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            log.action.includes("VOIDED") ||
                            log.action.includes("ARCHIVED")
                              ? "red"
                              : log.action.includes("FROZEN") ||
                                  log.action.includes("RESET")
                                ? "amber"
                                : "slate"
                          }
                        >
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-slate-700">
                        <span className="font-semibold">{log.entityType}</span>
                        {log.entityId && (
                          <span className="ml-1.5 font-mono text-slate-500">
                            ({log.entityId.slice(0, 8)}…)
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-expanded={isExpanded}
                          onClick={() => toggleExpanded(log.id)}
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="h-3.5 w-3.5" />
                              <span>Hide JSON</span>
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-3.5 w-3.5" />
                              <span>View JSON</span>
                            </>
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                    {isExpanded && (
                      <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                        <TableCell colSpan={5} className="p-4">
                          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3.5 font-mono text-xs text-emerald-300 leading-relaxed">
                            {JSON.stringify(
                              {
                                entityType: log.entityType,
                                entityId: log.entityId,
                                details: log.details,
                              },
                              null,
                              2
                            )}
                          </pre>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                );
              })}
            </TableBody>
          </Table>
        </TableWrapper>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
          <p className="text-xs text-slate-600 tabular-nums">
            Page {page} of {totalPages} ({total} entries)
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => applyFilters({ page: page - 1 })}
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Previous</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => applyFilters({ page: page + 1 })}
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
