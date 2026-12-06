"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Ban,
  CalendarPlus,
  Check,
  Copy,
  Edit3,
  KeyRound,
  Loader2,
  PlayCircle,
  ShieldAlert,
  Snowflake,
  Trash2,
  Upload,
} from "lucide-react";

import {
  resetMemberPasswordAction,
  updateMemberAction,
} from "@/actions/members";
import {
  freezeMembershipAction,
  renewMembershipAction,
  unfreezeMembershipAction,
} from "@/actions/memberships";
import { voidPaymentAction } from "@/actions/payments";
import { getPlansAction } from "@/actions/plans";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  compressMemberPhoto,
  formatImageSizeKb,
} from "@/lib/client/image-compress";
import {
  addDaysToYmd,
  diffDaysYmd,
  formatManilaDate,
  formatPhp,
  getManilaToday,
} from "@/lib/date";
import type {
  Gender,
  MemberListItemDTO,
  PhotoUploadResponse,
  PlanDTO,
  ReceiptDTO,
} from "@/types/contracts";

// ============================================================================
// 1. Renew Membership Modal (Early vs Late preview math)
// ============================================================================

export interface RenewMembershipModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: MemberListItemDTO | null;
  initialPlans?: PlanDTO[];
  onRenewed?: (result: {
    member: MemberListItemDTO;
    receipt: ReceiptDTO;
    renewalType: "EARLY" | "LATE";
  }) => void;
}

export function RenewMembershipModal(props: RenewMembershipModalProps) {
  if (!props.open || !props.member) return null;
  return (
    <RenewMembershipModalInner
      key={props.member.id}
      {...props}
      member={props.member}
    />
  );
}

function RenewMembershipModalInner({
  open,
  onOpenChange,
  member,
  initialPlans,
  onRenewed,
}: Omit<RenewMembershipModalProps, "member"> & { member: MemberListItemDTO }) {
  const router = useRouter();
  const [plans, setPlans] = React.useState<PlanDTO[]>(initialPlans ?? []);
  const [isLoadingPlans, setIsLoadingPlans] = React.useState(
    !initialPlans || initialPlans.length === 0
  );
  const [selectedPlanId, setSelectedPlanId] = React.useState<string>(() => {
    if (!initialPlans || initialPlans.length === 0) return "";
    if (
      member.currentMembership?.planId &&
      initialPlans.some((p) => p.id === member.currentMembership?.planId)
    ) {
      return member.currentMembership.planId;
    }
    const monthly = initialPlans.find((p) => /monthly/i.test(p.name));
    return (monthly ?? initialPlans[0]).id;
  });
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    void getPlansAction({ planType: "MEMBERSHIP", activeOnly: true })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setPlans(res.data);
          setSelectedPlanId((prev) => {
            if (res.data.some((p) => p.id === prev)) return prev;
            if (
              member.currentMembership?.planId &&
              res.data.some((p) => p.id === member.currentMembership?.planId)
            ) {
              return member.currentMembership.planId;
            }
            const monthly = res.data.find((p) => /monthly/i.test(p.name));
            return (monthly ?? res.data[0])?.id ?? "";
          });
        } else {
          setError(res.error);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Unable to load active membership plans.");
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPlans(false);
      });

    return () => {
      cancelled = true;
    };
  }, [member]);

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const todayPht = getManilaToday();
  const isEarlyRenewal =
    member.status === "ACTIVE" &&
    Boolean(member.currentMembership) &&
    member.currentMembership!.endDate >= todayPht;

  const baseDate = isEarlyRenewal
    ? member.currentMembership!.endDate
    : todayPht;
  const previewEndDate =
    selectedPlan?.durationDays && selectedPlan.durationDays > 0
      ? addDaysToYmd(baseDate, selectedPlan.durationDays)
      : null;

  const cannotRenew =
    member.status === "INACTIVE" || member.status === "FROZEN";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!member || !selectedPlan || isSubmitting || cannotRenew) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await renewMembershipAction({
        memberId: member.id,
        planId: selectedPlan.id,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      onRenewed?.(res.data);
      router.refresh();
    } catch {
      setError("Network error while renewing membership. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus className="h-5 w-5 text-emerald-600" />
            <span>Renew Membership</span>
          </DialogTitle>
          <DialogDescription>
            {member.fullName} (
            <span className="font-mono font-semibold text-slate-800">
              {member.gymId}
            </span>
            )
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {cannotRenew && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900">
              {member.status === "FROZEN"
                ? "This membership is currently FROZEN. Unfreeze it before renewing."
                : "Archived (INACTIVE) members must be reactivated before renewing."}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="renew-plan-select">Membership Plan</Label>
            <Select
              id="renew-plan-select"
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              disabled={isSubmitting || isLoadingPlans || cannotRenew}
            >
              {plans.length === 0 ? (
                <option value="">
                  {isLoadingPlans
                    ? "Loading plans…"
                    : "No active membership plans"}
                </option>
              ) : (
                plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatPhp(p.price)} ({p.durationDays} days)
                  </option>
                ))
              )}
            </Select>
          </div>

          {/* Early vs Late Renewal Preview Math */}
          {previewEndDate && !cannotRenew && (
            <div
              className={
                isEarlyRenewal
                  ? "rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 space-y-1"
                  : "rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-800 space-y-1"
              }
            >
              <p className="font-bold uppercase tracking-wider">
                {isEarlyRenewal
                  ? "Early Renewal (Extends Existing Expiry)"
                  : "Late Renewal (Starts Today)"}
              </p>
              <p className="tabular-nums leading-relaxed">
                {isEarlyRenewal ? (
                  <>
                    Current expiry:{" "}
                    <span className="font-semibold">
                      {formatManilaDate(baseDate)}
                    </span>{" "}
                    + {selectedPlan?.durationDays} days &rarr;{" "}
                    <span className="font-bold text-emerald-800">
                      {formatManilaDate(previewEndDate)}
                    </span>
                  </>
                ) : (
                  <>
                    Starts today:{" "}
                    <span className="font-semibold">
                      {formatManilaDate(todayPht)}
                    </span>{" "}
                    + {selectedPlan?.durationDays} days &rarr;{" "}
                    <span className="font-bold text-slate-900">
                      {formatManilaDate(previewEndDate)}
                    </span>
                  </>
                )}
              </p>
            </div>
          )}

          {/* Locked Cash Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Payment Method
              </p>
              <p className="text-sm font-semibold text-slate-800">
                CASH (Full Payment)
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Total Due
              </p>
              <p className="text-lg font-extrabold tabular-nums text-emerald-700">
                {selectedPlan ? formatPhp(selectedPlan.price) : "₱0.00"}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting || !selectedPlan || cannotRenew}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Processing…</span>
                </>
              ) : (
                <span>Confirm Cash &amp; Renew</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 2. Freeze Membership Modal
// ============================================================================

export interface FreezeMembershipModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: MemberListItemDTO | null;
  onFrozen?: (updated: MemberListItemDTO) => void;
}

export function FreezeMembershipModal(props: FreezeMembershipModalProps) {
  if (!props.open || !props.member) return null;
  return (
    <FreezeMembershipModalInner
      key={props.member.id}
      {...props}
      member={props.member}
    />
  );
}

function FreezeMembershipModalInner({
  open,
  onOpenChange,
  member,
  onFrozen,
}: Omit<FreezeMembershipModalProps, "member"> & {
  member: MemberListItemDTO;
}) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const todayPht = getManilaToday();
  const bankedDays = member.currentMembership
    ? Math.max(0, diffDaysYmd(member.currentMembership.endDate, todayPht))
    : 0;

  async function handleConfirm() {
    if (!member || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await freezeMembershipAction(member.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onOpenChange(false);
      onFrozen?.(res.data);
      router.refresh();
    } catch {
      setError("Failed to freeze membership. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Snowflake className="h-5 w-5 text-amber-600" />
            <span>Freeze Membership</span>
          </DialogTitle>
          <DialogDescription>
            Pause {member.fullName}&rsquo;s ({member.gymId}) active subscription
            and bank their remaining days.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2 text-sm text-amber-950">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                Remaining Days to Bank
              </span>
              <span className="text-xl font-extrabold tabular-nums text-amber-900">
                {bankedDays} {bankedDays === 1 ? "day" : "days"}
              </span>
            </div>
            {member.currentMembership && (
              <p className="text-xs text-amber-900 tabular-nums">
                Current expiry:{" "}
                <span className="font-semibold">
                  {formatManilaDate(member.currentMembership.endDate)}
                </span>{" "}
                &middot; Freeze effective today ({formatManilaDate(todayPht)}).
              </p>
            )}
            <p className="text-xs text-amber-900">
              While frozen, check-in is blocked until the membership is unfrozen.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="amber"
            onClick={handleConfirm}
            disabled={isSubmitting || member.status !== "ACTIVE"}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Freezing…</span>
              </>
            ) : (
              <span>Confirm Freeze</span>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 3. Unfreeze Membership Modal
// ============================================================================

export interface UnfreezeMembershipModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: MemberListItemDTO | null;
  onUnfrozen?: (updated: MemberListItemDTO) => void;
}

export function UnfreezeMembershipModal(props: UnfreezeMembershipModalProps) {
  if (!props.open || !props.member) return null;
  return (
    <UnfreezeMembershipModalInner
      key={props.member.id}
      {...props}
      member={props.member}
    />
  );
}

function UnfreezeMembershipModalInner({
  open,
  onOpenChange,
  member,
  onUnfrozen,
}: Omit<UnfreezeMembershipModalProps, "member"> & {
  member: MemberListItemDTO;
}) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const todayPht = getManilaToday();
  const bankedDays = member.currentMembership?.frozenRemainingDays ?? 0;
  const newEndDate = addDaysToYmd(todayPht, bankedDays);

  async function handleConfirm() {
    if (!member || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await unfreezeMembershipAction(member.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onOpenChange(false);
      onUnfrozen?.(res.data);
      router.refresh();
    } catch {
      setError("Failed to unfreeze membership. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PlayCircle className="h-5 w-5 text-emerald-600" />
            <span>Unfreeze &amp; Resume Membership</span>
          </DialogTitle>
          <DialogDescription>
            Restore {member.fullName}&rsquo;s ({member.gymId}) banked days from
            today.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-sm text-emerald-950">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                Banked Days Restored
              </span>
              <span className="font-bold tabular-nums">
                {bankedDays} {bankedDays === 1 ? "day" : "days"}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-emerald-200 pt-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                New Expiry Date
              </span>
              <span className="text-base font-extrabold tabular-nums text-emerald-900">
                {formatManilaDate(newEndDate)}
              </span>
            </div>
            {member.currentMembership?.frozenAt && (
              <p className="text-xs text-emerald-800 tabular-nums">
                Frozen since {formatManilaDate(member.currentMembership.frozenAt)}
                . Resuming sets status to ACTIVE immediately.
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={handleConfirm}
            disabled={isSubmitting || member.status !== "FROZEN"}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Resuming…</span>
              </>
            ) : (
              <span>Confirm Unfreeze &amp; Resume</span>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 4. Edit Member Profile Modal (with WebP photo upload)
// ============================================================================

export interface EditMemberModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: MemberListItemDTO | null;
  onUpdated?: (updated: MemberListItemDTO) => void;
}

const GENDER_OPTIONS: Array<{ value: Gender; label: string }> = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "OTHER", label: "Other" },
  { value: "PREFER_NOT_TO_SAY", label: "Prefer not to say" },
];

export function EditMemberModal(props: EditMemberModalProps) {
  if (!props.open || !props.member) return null;
  return (
    <EditMemberModalInner
      key={props.member.id}
      {...props}
      member={props.member}
    />
  );
}

function EditMemberModalInner({
  open,
  onOpenChange,
  member,
  onUpdated,
}: Omit<EditMemberModalProps, "member"> & { member: MemberListItemDTO }) {
  const router = useRouter();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = React.useState(member.fullName);
  const [contactNumber, setContactNumber] = React.useState(
    member.contactNumber
  );
  const [dateOfBirth, setDateOfBirth] = React.useState(member.dateOfBirth);
  const [gender, setGender] = React.useState<Gender>(member.gender);
  const [photoUrl, setPhotoUrl] = React.useState<string | null>(
    member.photoUrl
  );
  const [photoPreviewUrl, setPhotoPreviewUrl] = React.useState<string | null>(
    member.photoUrl
  );
  const [photoSizeLabel, setPhotoSizeLabel] = React.useState<string | null>(
    null
  );
  const [photoWarning, setPhotoWarning] = React.useState<string | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsUploadingPhoto(true);
    setPhotoWarning(null);
    setError(null);
    try {
      const compressed = await compressMemberPhoto(file);
      setPhotoPreviewUrl(compressed.dataUrl);
      setPhotoSizeLabel(`${formatImageSizeKb(compressed.sizeBytes)} WebP`);

      const formData = new FormData();
      formData.append("file", compressed.file);
      if (member) {
        formData.append("memberId", member.id);
      }

      const response = await fetch("/api/upload/photo", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });

      const body = (await response.json()) as
        | PhotoUploadResponse
        | { error?: string };

      if (!response.ok || !("ok" in body)) {
        setPhotoWarning(
          ("error" in body && body.error) || "Photo upload failed."
        );
        return;
      }

      setPhotoUrl(body.photoUrl);
      if (body.warning) {
        setPhotoWarning(body.warning);
      }
    } catch (err) {
      setPhotoWarning(
        err instanceof Error ? err.message : "Could not process photo."
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!member || isSubmitting || isUploadingPhoto) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await updateMemberAction({
        memberId: member.id,
        fullName: fullName.trim(),
        contactNumber: contactNumber.trim(),
        dateOfBirth,
        gender,
        photoUrl,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      onUpdated?.(res.data);
      router.refresh();
    } catch {
      setError("Failed to update member profile. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting && !isUploadingPhoto) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Edit3 className="h-5 w-5 text-emerald-600" />
            <span>Edit Member Profile</span>
          </DialogTitle>
          <DialogDescription>
            Update personal details for{" "}
            <span className="font-mono font-semibold text-slate-800">
              {member.gymId}
            </span>
            .
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 flex flex-wrap items-center gap-4">
            <MemberAvatar
              fullName={fullName || member.fullName}
              photoUrl={photoPreviewUrl}
              size="lg"
            />
            <div className="flex-1 min-w-[180px] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Member Photo
                </span>
                {photoSizeLabel && (
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    {photoSizeLabel}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileSelect}
                  className="sr-only"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isUploadingPhoto || isSubmitting}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{isUploadingPhoto ? "Uploading…" : "Change Photo"}</span>
                </Button>
                {photoPreviewUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isUploadingPhoto || isSubmitting}
                    onClick={() => {
                      setPhotoUrl(null);
                      setPhotoPreviewUrl(null);
                      setPhotoSizeLabel(null);
                    }}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </Button>
                )}
              </div>
              {photoWarning && (
                <p className="text-xs text-amber-800">{photoWarning}</p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-full-name">Full Name</Label>
            <Input
              id="edit-full-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-contact">Contact Number</Label>
              <Input
                id="edit-contact"
                type="tel"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-dob">Date of Birth</Label>
              <Input
                id="edit-dob"
                type="date"
                max={getManilaToday()}
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-gender">Gender</Label>
            <Select
              id="edit-gender"
              value={gender}
              onChange={(e) => setGender(e.target.value as Gender)}
              disabled={isSubmitting}
            >
              {GENDER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting || isUploadingPhoto}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <span>Save Changes</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 5. Reset Member Password Modal (One-Time Temporary Password Dialog)
// ============================================================================

export interface ResetPasswordModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: MemberListItemDTO | null;
}

export function ResetPasswordModal(props: ResetPasswordModalProps) {
  if (!props.open || !props.member) return null;
  return (
    <ResetPasswordModalInner
      key={props.member.id}
      {...props}
      member={props.member}
    />
  );
}

function ResetPasswordModalInner({
  open,
  onOpenChange,
  member,
}: Omit<ResetPasswordModalProps, "member"> & { member: MemberListItemDTO }) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{
    gymId: string;
    temporaryPassword: string;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);

  async function handleConfirmReset() {
    if (!member || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await resetMemberPasswordAction(member.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult(res.data);
      router.refresh();
    } catch {
      setError("Failed to reset member password. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopy() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(
        `GymFlow Password Reset\nGym ID: ${result.gymId}\nTemporary Password: ${result.temporaryPassword}`
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  if (result) {
    return (
      <Dialog
        open={open}
        onOpenChange={() => {
          // Require explicit acknowledgement before closing
        }}
        preventDismiss={true}
      >
        <DialogContent hideCloseButton={true} className="max-w-md">
          <DialogHeader className="pr-0">
            <DialogTitle className="flex items-center gap-2 text-emerald-800">
              <KeyRound className="h-5 w-5 text-emerald-600" />
              <span>One-Time Temporary Password</span>
            </DialogTitle>
            <DialogDescription>
              Provide this new temporary password to{" "}
              <span className="font-semibold text-slate-900">
                {member.fullName}
              </span>
              . They will be required to change it on next login.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
              <p className="font-medium leading-relaxed">
                Save or share this temporary password now. For security, it
                cannot be viewed again after closing.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-white space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Gym ID
                </span>
                <span className="font-mono text-base font-bold text-emerald-400">
                  {result.gymId}
                </span>
              </div>
              <div className="border-t border-slate-800 pt-3 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  New Temp Password
                </span>
                <span className="font-mono text-base font-bold text-white select-all">
                  {result.temporaryPassword}
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={handleCopy}
              className="w-full"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  <span>Copied Credentials!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy Credentials</span>
                </>
              )}
            </Button>
          </div>

          <DialogFooter className="border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="primary"
              onClick={() => onOpenChange(false)}
              className="w-full"
            >
              I Have Saved These Credentials — Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-amber-600" />
            <span>Reset Member Password</span>
          </DialogTitle>
          <DialogDescription>
            Generate a new temporary password for {member.fullName} (
            <span className="font-mono font-semibold">{member.gymId}</span>)?
            Their current password will stop working immediately.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="amber"
            onClick={handleConfirmReset}
            disabled={isSubmitting || member.status === "INACTIVE"}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Resetting…</span>
              </>
            ) : (
              <span>Generate Temp Password</span>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 6. Void Payment Modal (Mandatory reason >= 5 chars)
// ============================================================================

export interface VoidPaymentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  receipt: ReceiptDTO | null;
  onVoided?: (updated: ReceiptDTO) => void;
}

export function VoidPaymentModal(props: VoidPaymentModalProps) {
  if (!props.open || !props.receipt) return null;
  return (
    <VoidPaymentModalInner
      key={props.receipt.id}
      {...props}
      receipt={props.receipt}
    />
  );
}

function VoidPaymentModalInner({
  open,
  onOpenChange,
  receipt,
  onVoided,
}: Omit<VoidPaymentModalProps, "receipt"> & { receipt: ReceiptDTO }) {
  const router = useRouter();
  const [voidReason, setVoidReason] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!receipt || isSubmitting) return;

    const trimmed = voidReason.trim();
    if (trimmed.length < 5) {
      setError("Void reason must be at least 5 characters.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await voidPaymentAction({
        paymentId: receipt.id,
        voidReason: trimmed,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      onVoided?.(res.data);
      router.refresh();
    } catch {
      setError("Failed to void payment. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-700">
            <Ban className="h-5 w-5" />
            <span>Void Payment Receipt</span>
          </DialogTitle>
          <DialogDescription>
            Voided payments remain in the immutable ledger for audit history and
            are excluded from cash revenue totals.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-slate-900">
                {receipt.receiptNumber}
              </span>
              <span className="font-bold tabular-nums text-slate-900">
                {formatPhp(receipt.amount)}
              </span>
            </div>
            <p className="text-xs text-slate-600">
              {receipt.payerName} &middot; {receipt.planNameSnapshot}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="void-reason">
              Reason for Voiding (min. 5 characters)
            </Label>
            <textarea
              id="void-reason"
              rows={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Duplicate cash entry recorded by mistake…"
              disabled={isSubmitting}
              required
              minLength={5}
              maxLength={500}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 focus-visible:border-emerald-600 disabled:bg-slate-100"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Voiding…</span>
                </>
              ) : (
                <span>Confirm Void Payment</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
