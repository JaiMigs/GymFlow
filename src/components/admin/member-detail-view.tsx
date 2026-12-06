"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowLeft,
  Ban,
  CalendarCheck,
  CalendarPlus,
  Edit3,
  FileText,
  KeyRound,
  PlayCircle,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Snowflake,
} from "lucide-react";

import {
  archiveMemberAction,
  reactivateMemberAction,
} from "@/actions/members";
import {
  EditMemberModal,
  FreezeMembershipModal,
  RenewMembershipModal,
  ResetPasswordModal,
  UnfreezeMembershipModal,
  VoidPaymentModal,
} from "@/components/admin/member-lifecycle-modals";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { QrCodeCard } from "@/components/shared/qr-code-card";
import { ReceiptModal } from "@/components/shared/receipt-modal";
import {
  resolveMemberDisplayStatus,
  StatusBadge,
} from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableWrapper,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatManilaDate,
  formatManilaDateTime,
  formatPhp,
} from "@/lib/date";
import type {
  CheckInMethod,
  Gender,
  MemberListItemDTO,
  PlanDTO,
  ReceiptDTO,
} from "@/types/contracts";

export interface MemberDetailViewProps {
  member: MemberListItemDTO;
  attendance: Array<{
    id: string;
    checkInMethod: CheckInMethod;
    checkedInAt: string;
  }>;
  payments: ReceiptDTO[];
  membershipPlans: PlanDTO[];
  gymName: string;
}

const GENDER_LABELS: Record<Gender, string> = {
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
  PREFER_NOT_TO_SAY: "Prefer not to say",
};

export function MemberDetailView({
  member,
  attendance,
  payments,
  membershipPlans,
  gymName,
}: MemberDetailViewProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState("qr");

  const [renewOpen, setRenewOpen] = React.useState(false);
  const [freezeOpen, setFreezeOpen] = React.useState(false);
  const [unfreezeOpen, setUnfreezeOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);
  const [resetPwOpen, setResetPwOpen] = React.useState(false);
  const [printQrOpen, setPrintQrOpen] = React.useState(false);

  const [archiveConfirmOpen, setArchiveConfirmOpen] = React.useState(false);
  const [isArchiving, setIsArchiving] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const [receiptToView, setReceiptToView] = React.useState<ReceiptDTO | null>(
    null
  );
  const [paymentToVoid, setPaymentToVoid] = React.useState<ReceiptDTO | null>(
    null
  );

  const displayStatus = resolveMemberDisplayStatus(member);
  const isArchived = member.status === "INACTIVE";
  const isFrozen = member.status === "FROZEN";
  const isActive = member.status === "ACTIVE";

  async function handleArchiveOrReactivate() {
    if (isArchiving) return;
    setIsArchiving(true);
    setActionError(null);
    try {
      const res = isArchived
        ? await reactivateMemberAction(member.id)
        : await archiveMemberAction(member.id);

      if (!res.ok) {
        setActionError(res.error);
        return;
      }

      setArchiveConfirmOpen(false);
      router.refresh();
    } catch {
      setActionError("Action failed. Please try again.");
    } finally {
      setIsArchiving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb Back */}
      <div className="flex items-center justify-between gap-2 print:hidden">
        <Link
          href="/admin/members"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Members Directory</span>
        </Link>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 print:hidden"
        >
          {actionError}
        </div>
      )}

      {/* Member Header Card */}
      <Card className="print:hidden">
        <CardContent className="p-5 sm:p-6 space-y-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <MemberAvatar
                fullName={member.fullName}
                photoUrl={member.photoUrl}
                size="xl"
              />
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    {member.fullName}
                  </h1>
                  <StatusBadge status={displayStatus} />
                </div>
                <p className="font-mono text-sm font-bold text-emerald-700">
                  {member.gymId}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                  <span>Contact: {member.contactNumber}</span>
                  <span>DOB: {formatManilaDate(member.dateOfBirth)}</span>
                  <span>Gender: {GENDER_LABELS[member.gender]}</span>
                </div>
              </div>
            </div>

            {/* Current Subscription Summary Box */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 min-w-[240px] space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Current Subscription
              </p>
              {member.currentMembership ? (
                <>
                  <p className="text-sm font-bold text-slate-900">
                    {member.currentMembership.planName}
                  </p>
                  {isFrozen ? (
                    <p className="text-xs font-semibold text-amber-800 tabular-nums">
                      Frozen{" "}
                      {member.currentMembership.frozenAt
                        ? `on ${formatManilaDate(member.currentMembership.frozenAt)}`
                        : ""}{" "}
                      &middot;{" "}
                      {member.currentMembership.frozenRemainingDays ?? 0} days
                      banked
                    </p>
                  ) : (
                    <>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {formatManilaDate(member.currentMembership.startDate)}{" "}
                        &rarr;{" "}
                        {formatManilaDate(member.currentMembership.endDate)}
                      </p>
                      <p className="text-xs font-bold tabular-nums text-slate-800">
                        {member.currentMembership.daysRemaining}{" "}
                        {member.currentMembership.daysRemaining === 1
                          ? "day"
                          : "days"}{" "}
                        remaining
                      </p>
                    </>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  No subscription record found.
                </p>
              )}
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={isArchived || isFrozen}
              title={
                isFrozen
                  ? "Unfreeze membership before renewing"
                  : isArchived
                    ? "Reactivate member before renewing"
                    : undefined
              }
              onClick={() => setRenewOpen(true)}
            >
              <CalendarPlus className="h-4 w-4" />
              <span>Renew Membership</span>
            </Button>

            {isActive && (
              <Button
                type="button"
                variant="amber"
                size="md"
                onClick={() => setFreezeOpen(true)}
              >
                <Snowflake className="h-4 w-4" />
                <span>Freeze</span>
              </Button>
            )}

            {isFrozen && (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => setUnfreezeOpen(true)}
              >
                <PlayCircle className="h-4 w-4" />
                <span>Unfreeze</span>
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setEditOpen(true)}
            >
              <Edit3 className="h-4 w-4" />
              <span>Edit Profile</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setPrintQrOpen(true)}
            >
              <Printer className="h-4 w-4" />
              <span>Print QR Card</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={isArchived}
              onClick={() => setResetPwOpen(true)}
            >
              <KeyRound className="h-4 w-4" />
              <span>Reset Password</span>
            </Button>

            <Button
              type="button"
              variant={isArchived ? "secondary" : "destructive"}
              size="md"
              onClick={() => setArchiveConfirmOpen(true)}
            >
              {isArchived ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  <span>Reactivate</span>
                </>
              ) : (
                <>
                  <Archive className="h-4 w-4" />
                  <span>Archive</span>
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Tabs: Digital QR ID | Attendance History | Payments & Receipts */}
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="print:hidden"
      >
        <TabsList aria-label="Member record sections">
          <TabsTrigger value="qr">
            <QrCode className="h-4 w-4" />
            <span>Digital QR ID</span>
          </TabsTrigger>
          <TabsTrigger value="attendance">
            <CalendarCheck className="h-4 w-4" />
            <span>Attendance ({attendance.length})</span>
          </TabsTrigger>
          <TabsTrigger value="payments">
            <Receipt className="h-4 w-4" />
            <span>Payments ({payments.length})</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="qr">
          <Card>
            <CardContent className="p-6">
              <QrCodeCard
                gymId={member.gymId}
                fullName={member.fullName}
                photoUrl={member.photoUrl}
                status={displayStatus}
                gymName={gymName}
                planName={member.currentMembership?.planName}
                showPrintButton={true}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="attendance">
          <Card>
            <CardHeader>
              <CardTitle>Check-In History (Last 50)</CardTitle>
            </CardHeader>
            <CardContent>
              {attendance.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  No check-ins recorded for this member yet.
                </p>
              ) : (
                <TableWrapper>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Check-In Date &amp; Time (PHT)</TableHead>
                        <TableHead>Method</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {attendance.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="tabular-nums font-medium text-slate-900">
                            {formatManilaDateTime(log.checkedInAt)} PHT
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                log.checkInMethod === "QR" ? "emerald" : "slate"
                              }
                            >
                              {log.checkInMethod}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableWrapper>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments">
          <Card>
            <CardHeader>
              <CardTitle>Cash Payments &amp; Receipts</CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  No payment receipts recorded for this member yet.
                </p>
              ) : (
                <TableWrapper>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Receipt #</TableHead>
                        <TableHead>Paid At (PHT)</TableHead>
                        <TableHead>Plan</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {payments.map((receipt) => (
                        <TableRow key={receipt.id}>
                          <TableCell className="font-mono text-xs font-semibold text-slate-900">
                            {receipt.receiptNumber}
                          </TableCell>
                          <TableCell className="tabular-nums text-xs text-slate-600">
                            {formatManilaDateTime(receipt.paidAt)}
                          </TableCell>
                          <TableCell className="text-slate-800">
                            {receipt.planNameSnapshot}
                          </TableCell>
                          <TableCell className="tabular-nums font-semibold text-slate-900">
                            {formatPhp(receipt.amount)}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={receipt.status} />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setReceiptToView(receipt)}
                              >
                                <FileText className="h-3.5 w-3.5" />
                                <span>Receipt</span>
                              </Button>
                              {receipt.status === "PAID" && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setPaymentToVoid(receipt)}
                                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  <span>Void</span>
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableWrapper>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Print QR Card Modal */}
      <Dialog open={printQrOpen} onOpenChange={setPrintQrOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader className="print:hidden">
            <DialogTitle>Print Member QR Card</DialogTitle>
          </DialogHeader>
          <QrCodeCard
            gymId={member.gymId}
            fullName={member.fullName}
            photoUrl={member.photoUrl}
            status={displayStatus}
            gymName={gymName}
            planName={member.currentMembership?.planName}
            showPrintButton={true}
          />
        </DialogContent>
      </Dialog>

      {/* Lifecycle Modals */}
      <RenewMembershipModal
        open={renewOpen}
        onOpenChange={setRenewOpen}
        member={member}
        initialPlans={membershipPlans}
        onRenewed={({ receipt }) => {
          setReceiptToView(receipt);
        }}
      />

      <FreezeMembershipModal
        open={freezeOpen}
        onOpenChange={setFreezeOpen}
        member={member}
      />

      <UnfreezeMembershipModal
        open={unfreezeOpen}
        onOpenChange={setUnfreezeOpen}
        member={member}
      />

      <EditMemberModal
        open={editOpen}
        onOpenChange={setEditOpen}
        member={member}
      />

      <ResetPasswordModal
        open={resetPwOpen}
        onOpenChange={setResetPwOpen}
        member={member}
      />

      <VoidPaymentModal
        open={Boolean(paymentToVoid)}
        onOpenChange={(next) => {
          if (!next) setPaymentToVoid(null);
        }}
        receipt={paymentToVoid}
      />

      <ConfirmDialog
        open={archiveConfirmOpen}
        onOpenChange={setArchiveConfirmOpen}
        title={isArchived ? "Reactivate Member" : "Archive Member (Set Inactive)"}
        description={
          isArchived
            ? `Restore ${member.fullName} (${member.gymId}) and re-evaluate their subscription status?`
            : `Archiving ${member.fullName} (${member.gymId}) sets their status to INACTIVE and disables portal login while preserving all history.`
        }
        confirmLabel={isArchived ? "Reactivate Member" : "Archive Member"}
        confirmVariant={isArchived ? "primary" : "destructive"}
        isLoading={isArchiving}
        onConfirm={handleArchiveOrReactivate}
      />

      <ReceiptModal
        open={Boolean(receiptToView)}
        onOpenChange={(next) => {
          if (!next) setReceiptToView(null);
        }}
        receipt={receiptToView}
      />
    </div>
  );
}
