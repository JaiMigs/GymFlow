"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Search,
  UserPlus,
  Users,
} from "lucide-react";

import { RegisterMemberModal } from "@/components/admin/register-member-modal";
import { MemberAvatar } from "@/components/shared/member-avatar";
import {
  resolveMemberDisplayStatus,
  StatusBadge,
} from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableWrapper,
} from "@/components/ui/table";
import { cn } from "@/lib/client/cn";
import { formatManilaDate } from "@/lib/date";
import type {
  MemberListItemDTO,
  MemberStatus,
  PlanDTO,
} from "@/types/contracts";

export type MemberStatusFilter = "ALL" | MemberStatus | "EXPIRING_SOON";

export interface MembersDirectoryProps {
  initialItems: MemberListItemDTO[];
  initialTotal: number;
  initialSearch: string;
  initialStatus: MemberStatusFilter;
  initialPage: number;
  pageSize: number;
  membershipPlans: PlanDTO[];
}

const STATUS_FILTERS: Array<{ value: MemberStatusFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "ACTIVE", label: "Active" },
  { value: "EXPIRING_SOON", label: "Expiring Soon" },
  { value: "EXPIRED", label: "Expired" },
  { value: "FROZEN", label: "Frozen" },
  { value: "INACTIVE", label: "Inactive" },
];

export function MembersDirectory({
  initialItems,
  initialTotal,
  initialSearch,
  initialStatus,
  initialPage,
  pageSize,
  membershipPlans,
}: MembersDirectoryProps) {
  const router = useRouter();
  const [searchInput, setSearchInput] = React.useState(initialSearch);
  const [registerOpen, setRegisterOpen] = React.useState(false);

  const totalPages = Math.max(1, Math.ceil(initialTotal / pageSize));

  function navigateWithParams(next: {
    search?: string;
    status?: MemberStatusFilter;
    page?: number;
  }) {
    const params = new URLSearchParams();
    const s = next.search !== undefined ? next.search : initialSearch;
    const st = next.status !== undefined ? next.status : initialStatus;
    const pg = next.page !== undefined ? next.page : 1;

    if (s.trim()) params.set("search", s.trim());
    if (st && st !== "ALL") params.set("status", st);
    if (pg > 1) params.set("page", String(pg));

    const qs = params.toString();
    router.push(qs ? `/admin/members?${qs}` : "/admin/members");
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    navigateWithParams({ search: searchInput, page: 1 });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Members Directory
          </h1>
          <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
            {initialTotal} total {initialTotal === 1 ? "member" : "members"}
            {initialStatus !== "ALL"
              ? ` filtered by ${initialStatus.replace("_", " ")}`
              : ""}
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          onClick={() => setRegisterOpen(true)}
        >
          <UserPlus className="h-4 w-4" />
          <span>+ Register Member</span>
        </Button>
      </div>

      {/* Search & Status Filter Bar */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              />
              <Input
                aria-label="Search members by name, Gym ID, or contact number"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by full name, GYM-0001, or contact number…"
                className="pl-9"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" variant="secondary">
                Search
              </Button>
              {(initialSearch || initialStatus !== "ALL") && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSearchInput("");
                    router.push("/admin/members");
                  }}
                >
                  Reset
                </Button>
              )}
            </div>
          </form>

          <div
            role="group"
            aria-label="Filter members by status"
            className="flex flex-wrap items-center gap-2"
          >
            {STATUS_FILTERS.map((f) => {
              const active = initialStatus === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => navigateWithParams({ status: f.value, page: 1 })}
                  className={cn(
                    "min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600",
                    active
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  )}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      {initialItems.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Users className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              No members match your filters
            </h2>
            <p className="text-sm text-slate-500">
              Try clearing your search query or register a new member.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop Table */}
          <TableWrapper className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Gym ID</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Expiry / Banked</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Profile</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {initialItems.map((member) => {
                  const displayStatus = resolveMemberDisplayStatus(member);
                  return (
                    <TableRow
                      key={member.id}
                      onClick={() => router.push(`/admin/members/${member.id}`)}
                      className="cursor-pointer"
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <MemberAvatar
                            fullName={member.fullName}
                            photoUrl={member.photoUrl}
                            size="sm"
                          />
                          <span className="font-semibold text-slate-900">
                            {member.fullName}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold text-slate-800">
                        {member.gymId}
                      </TableCell>
                      <TableCell className="tabular-nums text-slate-600">
                        {member.contactNumber}
                      </TableCell>
                      <TableCell className="text-slate-700">
                        {member.currentMembership?.planName ?? "—"}
                      </TableCell>
                      <TableCell className="tabular-nums text-slate-700">
                        {member.status === "FROZEN" && member.currentMembership
                          ? `${member.currentMembership.frozenRemainingDays ?? 0}d banked`
                          : member.currentMembership
                            ? formatManilaDate(member.currentMembership.endDate)
                            : "—"}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={displayStatus} />
                      </TableCell>
                      <TableCell
                        className="text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Link
                          href={`/admin/members/${member.id}`}
                          className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Manage
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableWrapper>

          {/* Mobile Summary Cards */}
          <div className="space-y-3 md:hidden">
            {initialItems.map((member) => {
              const displayStatus = resolveMemberDisplayStatus(member);
              return (
                <Link
                  key={member.id}
                  href={`/admin/members/${member.id}`}
                  className="block rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:bg-slate-50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar
                        fullName={member.fullName}
                        photoUrl={member.photoUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">
                          {member.fullName}
                        </p>
                        <p className="font-mono text-xs font-semibold text-slate-600">
                          {member.gymId}
                        </p>
                      </div>
                    </div>
                    <StatusBadge status={displayStatus} />
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                    <span>{member.currentMembership?.planName ?? "No plan"}</span>
                    <span>
                      {member.status === "FROZEN" && member.currentMembership
                        ? `${member.currentMembership.frozenRemainingDays ?? 0}d banked`
                        : member.currentMembership
                          ? `Exp: ${formatManilaDate(member.currentMembership.endDate)}`
                          : "—"}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
          <p className="text-xs text-slate-600 tabular-nums">
            Page {initialPage} of {totalPages} ({initialTotal} members)
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={initialPage <= 1}
              onClick={() => navigateWithParams({ page: initialPage - 1 })}
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Previous</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={initialPage >= totalPages}
              onClick={() => navigateWithParams({ page: initialPage + 1 })}
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      <RegisterMemberModal
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        initialPlans={membershipPlans}
      />
    </div>
  );
}
