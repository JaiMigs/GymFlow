"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  FileText,
  KeyRound,
  Loader2,
  ShieldAlert,
  Trash2,
  Upload,
  UserPlus,
} from "lucide-react";

import { registerMemberAction } from "@/actions/members";
import { getPlansAction } from "@/actions/plans";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { ReceiptModal } from "@/components/shared/receipt-modal";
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
import { formatManilaDate, formatPhp, getManilaToday } from "@/lib/date";
import type {
  Gender,
  MemberListItemDTO,
  PhotoUploadResponse,
  PlanDTO,
  ReceiptDTO,
} from "@/types/contracts";

export interface RegisterMemberModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPlans?: PlanDTO[];
  onRegistered?: (result: {
    member: MemberListItemDTO;
    temporaryPassword: string;
    receipt: ReceiptDTO;
  }) => void;
}

const GENDER_OPTIONS: Array<{ value: Gender; label: string }> = [
  { value: "MALE", label: "Male" },
  { value: "FEMALE", label: "Female" },
  { value: "OTHER", label: "Other" },
  { value: "PREFER_NOT_TO_SAY", label: "Prefer not to say" },
];

export function RegisterMemberModal(props: RegisterMemberModalProps) {
  if (!props.open) return null;
  return <RegisterMemberModalInner {...props} />;
}

function RegisterMemberModalInner({
  open,
  onOpenChange,
  initialPlans,
  onRegistered,
}: RegisterMemberModalProps) {
  const router = useRouter();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);

  const [plans, setPlans] = React.useState<PlanDTO[]>(initialPlans ?? []);
  const [isLoadingPlans, setIsLoadingPlans] = React.useState(
    !initialPlans || initialPlans.length === 0
  );

  const [fullName, setFullName] = React.useState("");
  const [contactNumber, setContactNumber] = React.useState("");
  const [dateOfBirth, setDateOfBirth] = React.useState("");
  const [gender, setGender] = React.useState<Gender>("MALE");
  const [planId, setPlanId] = React.useState<string>(() => {
    if (!initialPlans || initialPlans.length === 0) return "";
    const monthly = initialPlans.find((p) => /monthly/i.test(p.name));
    return (monthly ?? initialPlans[0]).id;
  });

  const [photoUrl, setPhotoUrl] = React.useState<string | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = React.useState<string | null>(
    null
  );
  const [photoSizeLabel, setPhotoSizeLabel] = React.useState<string | null>(
    null
  );
  const [photoWarning, setPhotoWarning] = React.useState<string | null>(null);
  const [isUploadingPhoto, setIsUploadingPhoto] = React.useState(false);
  const [cameraOpen, setCameraOpen] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<
    Record<string, string[]>
  >({});

  const [credentialsResult, setCredentialsResult] = React.useState<{
    member: MemberListItemDTO;
    temporaryPassword: string;
    receipt: ReceiptDTO;
  } | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [receiptOpen, setReceiptOpen] = React.useState(false);

  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    void getPlansAction({ planType: "MEMBERSHIP", activeOnly: true })
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setPlans(res.data);
          setPlanId((prev) => {
            if (res.data.some((p) => p.id === prev)) return prev;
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
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  React.useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [cameraOpen]);

  function resetAll() {
    stopCamera();
    setFullName("");
    setContactNumber("");
    setDateOfBirth("");
    setGender("MALE");
    setPhotoUrl(null);
    setPhotoPreviewUrl(null);
    setPhotoSizeLabel(null);
    setPhotoWarning(null);
    setCameraError(null);
    setError(null);
    setFieldErrors({});
    setCredentialsResult(null);
    setCopied(false);
    setReceiptOpen(false);
  }

  function handleFormDialogChange(nextOpen: boolean) {
    if (isSubmitting || isUploadingPhoto) return;
    if (!nextOpen) {
      resetAll();
    }
    onOpenChange(nextOpen);
  }

  async function processAndUploadPhoto(rawFile: File) {
    setIsUploadingPhoto(true);
    setPhotoWarning(null);
    setError(null);
    try {
      const compressed = await compressMemberPhoto(rawFile);
      setPhotoPreviewUrl(compressed.dataUrl);
      setPhotoSizeLabel(`${formatImageSizeKb(compressed.sizeBytes)} WebP`);

      const formData = new FormData();
      formData.append("file", compressed.file);

      const response = await fetch("/api/upload/photo", {
        method: "POST",
        credentials: "same-origin",
        body: formData,
      });

      const body = (await response.json()) as
        | PhotoUploadResponse
        | { error?: string };

      if (!response.ok || !("ok" in body)) {
        setPhotoUrl(null);
        setPhotoWarning(
          ("error" in body && body.error) ||
            "Photo upload failed. Member can still be registered without a photo."
        );
        return;
      }

      setPhotoUrl(body.photoUrl);
      if (body.warning) {
        setPhotoWarning(body.warning);
      }
    } catch (err) {
      setPhotoUrl(null);
      setPhotoPreviewUrl(null);
      setPhotoSizeLabel(null);
      setPhotoWarning(
        err instanceof Error
          ? err.message
          : "Could not process photo. Try another JPEG, PNG, or WebP image."
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    stopCamera();
    await processAndUploadPhoto(file);
  }

  async function handleOpenCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Camera capture is not supported in this browser. Please upload a photo file."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      setCameraError(
        "Camera permission denied or unavailable. Please upload a photo file instead."
      );
    }
  }

  async function handleCaptureFromCamera() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92)
    );
    if (!blob) return;

    const capturedFile = new File([blob], "webcam-capture.jpg", {
      type: "image/jpeg",
    });
    await processAndUploadPhoto(capturedFile);
  }

  function handleClearPhoto() {
    setPhotoUrl(null);
    setPhotoPreviewUrl(null);
    setPhotoSizeLabel(null);
    setPhotoWarning(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting || isUploadingPhoto) return;

    if (!planId) {
      setError("Please select an initial membership plan.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setFieldErrors({});

    try {
      const res = await registerMemberAction({
        fullName: fullName.trim(),
        contactNumber: contactNumber.trim(),
        dateOfBirth,
        gender,
        planId,
        photoUrl,
      });

      if (!res.ok) {
        setError(res.error);
        if (res.fieldErrors) {
          setFieldErrors(res.fieldErrors);
        }
        return;
      }

      stopCamera();
      setCredentialsResult(res.data);
      onRegistered?.(res.data);
      router.refresh();
    } catch {
      setError("Network error while registering member. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCopyCredentials() {
    if (!credentialsResult) return;
    const text = `GymFlow Member Login\nGym ID: ${credentialsResult.member.gymId}\nTemporary Password: ${credentialsResult.temporaryPassword}\n(Please change your password on first login.)`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  function handleFinishCredentials() {
    resetAll();
    onOpenChange(false);
  }

  const selectedPlan = plans.find((p) => p.id === planId) ?? null;
  const maxDob = getManilaToday();

  // 1) Registration Form Dialog
  if (!credentialsResult) {
    return (
      <Dialog open={open} onOpenChange={handleFormDialogChange}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-emerald-600" />
              <span>Register New Member</span>
            </DialogTitle>
            <DialogDescription>
              Assigns a sequential Gym ID, generates a one-time temporary
              password, and records full cash payment.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Photo Upload / Camera Capture */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center gap-4">
                <MemberAvatar
                  fullName={fullName || "New Member"}
                  photoUrl={photoPreviewUrl}
                  size="lg"
                />
                <div className="flex-1 min-w-[200px] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Profile Photo (Optional)
                    </span>
                    {photoSizeLabel && (
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 tabular-nums">
                        {photoSizeLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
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
                      <span>
                        {isUploadingPhoto ? "Compressing…" : "Upload Photo"}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isUploadingPhoto || isSubmitting}
                      onClick={cameraOpen ? stopCamera : handleOpenCamera}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>{cameraOpen ? "Close Camera" : "Use Camera"}</span>
                    </Button>
                    {photoPreviewUrl && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isUploadingPhoto || isSubmitting}
                        onClick={handleClearPhoto}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {cameraOpen && (
                <div className="space-y-2 pt-2 border-t border-slate-200">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full max-h-56 rounded-lg bg-slate-900 object-cover"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={stopCamera}
                    >
                      Cancel Camera
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleCaptureFromCamera}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Capture Photo
                    </Button>
                  </div>
                </div>
              )}

              {cameraError && (
                <p className="text-xs text-red-700">{cameraError}</p>
              )}
              {photoWarning && (
                <p className="text-xs text-amber-800">{photoWarning}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-full-name">Full Name</Label>
              <Input
                id="reg-full-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Juan Dela Cruz…"
                disabled={isSubmitting}
                required
              />
              {fieldErrors.fullName?.[0] && (
                <p className="text-xs font-medium text-red-600">
                  {fieldErrors.fullName[0]}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="reg-contact">Contact Number</Label>
                <Input
                  id="reg-contact"
                  type="tel"
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  placeholder="0917 123 4567"
                  disabled={isSubmitting}
                  required
                />
                {fieldErrors.contactNumber?.[0] && (
                  <p className="text-xs font-medium text-red-600">
                    {fieldErrors.contactNumber[0]}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-dob">Date of Birth</Label>
                <Input
                  id="reg-dob"
                  type="date"
                  max={maxDob}
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
                {fieldErrors.dateOfBirth?.[0] && (
                  <p className="text-xs font-medium text-red-600">
                    {fieldErrors.dateOfBirth[0]}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="reg-gender">Gender</Label>
                <Select
                  id="reg-gender"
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

              <div className="space-y-1.5">
                <Label htmlFor="reg-plan">Initial Membership Plan</Label>
                <Select
                  id="reg-plan"
                  value={planId}
                  onChange={(e) => setPlanId(e.target.value)}
                  disabled={isSubmitting || isLoadingPlans}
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
                {fieldErrors.planId?.[0] && (
                  <p className="text-xs font-medium text-red-600">
                    {fieldErrors.planId[0]}
                  </p>
                )}
              </div>
            </div>

            {/* Locked Cash Payment Summary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Cash Collection Summary
                </p>
                <p className="text-sm font-semibold text-slate-800">
                  {selectedPlan
                    ? `${selectedPlan.name} (${selectedPlan.durationDays} days)`
                    : "Select a plan"}{" "}
                  &middot; CASH &middot; FULL
                </p>
              </div>
              <p className="text-lg font-extrabold tabular-nums text-emerald-700">
                {selectedPlan ? formatPhp(selectedPlan.price) : "₱0.00"}
              </p>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleFormDialogChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={isSubmitting || isUploadingPhoto || !selectedPlan}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Registering…</span>
                  </>
                ) : (
                  <span>Confirm Cash &amp; Register Member</span>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    );
  }

  // 2) Non-dismissible One-Time Credentials Dialog
  return (
    <>
      <Dialog
        open={open && !receiptOpen}
        onOpenChange={() => {
          // Intentionally non-dismissible via backdrop/Escape; require explicit acknowledgement button
        }}
        preventDismiss={true}
      >
        <DialogContent hideCloseButton={true} className="max-w-md">
          <DialogHeader className="pr-0">
            <DialogTitle className="flex items-center gap-2 text-emerald-800">
              <KeyRound className="h-5 w-5 text-emerald-600" />
              <span>Member Registered — One-Time Credentials</span>
            </DialogTitle>
            <DialogDescription>
              Share these login credentials with{" "}
              <span className="font-semibold text-slate-900">
                {credentialsResult.member.fullName}
              </span>
              .
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
              <p className="leading-relaxed font-medium">
                Save or share this temporary password now. For security, it
                cannot be viewed again after closing this window.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-white space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Gym ID
                </span>
                <span className="font-mono text-base font-bold tracking-wider text-emerald-400">
                  {credentialsResult.member.gymId}
                </span>
              </div>
              <div className="border-t border-slate-800 pt-3 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Temp Password
                </span>
                <span className="font-mono text-base font-bold tracking-wider text-white select-all">
                  {credentialsResult.temporaryPassword}
                </span>
              </div>
              {credentialsResult.member.currentMembership && (
                <div className="border-t border-slate-800 pt-2.5 flex items-center justify-between gap-2 text-xs text-slate-300">
                  <span>Valid Through</span>
                  <span className="tabular-nums font-medium">
                    {formatManilaDate(
                      credentialsResult.member.currentMembership.endDate
                    )}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={handleCopyCredentials}
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-600" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>Copy Credentials</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setReceiptOpen(true)}
              >
                <FileText className="h-4 w-4" />
                <span>View / Print Receipt</span>
              </Button>
            </div>
          </div>

          <DialogFooter className="border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="primary"
              onClick={handleFinishCredentials}
              className="w-full"
            >
              I Have Saved These Credentials — Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReceiptModal
        open={receiptOpen}
        onOpenChange={setReceiptOpen}
        receipt={credentialsResult.receipt}
      />
    </>
  );
}
