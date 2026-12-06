"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  CalendarPlus,
  Camera,
  CheckCircle2,
  Clock,
  Keyboard,
  Loader2,
  PlayCircle,
  QrCode,
  Search,
  Snowflake,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";

import {
  lookupMemberForCheckInAction,
  performCheckInAction,
} from "@/actions/checkin";
import { getAdminDashboardAction } from "@/actions/reports";
import {
  RenewMembershipModal,
  UnfreezeMembershipModal,
} from "@/components/admin/member-lifecycle-modals";
import { MemberAvatar } from "@/components/shared/member-avatar";
import { ReceiptModal } from "@/components/shared/receipt-modal";
import {
  resolveMemberDisplayStatus,
  StatusBadge,
} from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { playErrorTone, playSuccessChime } from "@/lib/client/export-utils";
import { formatManilaDate, formatManilaDateTime } from "@/lib/date";
import type {
  AdminDashboardDTO,
  CheckInMethod,
  CheckInResultDTO,
  MemberListItemDTO,
  PlanDTO,
  ReceiptDTO,
} from "@/types/contracts";

export interface CheckInStationProps {
  initialRecentCheckIns: AdminDashboardDTO["recentCheckIns"];
  membershipPlans: PlanDTO[];
}

const GYM_ID_EXACT_REGEX = /^gym-\d{1,}$/i;
const UUID_EXACT_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function CheckInStation({
  initialRecentCheckIns,
  membershipPlans,
}: CheckInStationProps) {
  const router = useRouter();
  const scannerInputRef = React.useRef<HTMLInputElement | null>(null);
  const autoResetTimerRef = React.useRef<number | null>(null);
  const lastCameraScanRef = React.useRef<{ code: string; at: number } | null>(
    null
  );

  const [inputMode, setInputMode] = React.useState<"usb" | "camera">("usb");
  const [query, setQuery] = React.useState("");
  const [soundEnabled, setSoundEnabled] = React.useState(true);
  const [isCheckingIn, setIsCheckingIn] = React.useState(false);
  const [isSearching, setIsSearching] = React.useState(false);
  const [matches, setMatches] = React.useState<MemberListItemDTO[]>([]);
  const [lookupError, setLookupError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<CheckInResultDTO | null>(null);
  const [recentCheckIns, setRecentCheckIns] = React.useState(
    initialRecentCheckIns
  );

  // Camera scanner state
  const [cameraStatus, setCameraStatus] = React.useState<
    "idle" | "starting" | "active" | "error"
  >("idle");
  const [cameraError, setCameraError] = React.useState<string | null>(null);

  // Inline remediation modals for blocked states
  const [renewMember, setRenewMember] =
    React.useState<MemberListItemDTO | null>(null);
  const [unfreezeMember, setUnfreezeMember] =
    React.useState<MemberListItemDTO | null>(null);
  const [receiptToShow, setReceiptToShow] = React.useState<ReceiptDTO | null>(
    null
  );

  const clearAutoResetTimer = React.useCallback(() => {
    if (autoResetTimerRef.current !== null) {
      window.clearTimeout(autoResetTimerRef.current);
      autoResetTimerRef.current = null;
    }
  }, []);

  const focusScannerInput = React.useCallback(() => {
    if (inputMode !== "usb") return;
    window.requestAnimationFrame(() => {
      scannerInputRef.current?.focus();
    });
  }, [inputMode]);

  // Auto-focus desktop scanner input on mount
  React.useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      focusScannerInput();
    }
    return () => clearAutoResetTimer();
  }, [focusScannerInput, clearAutoResetTimer]);

  const refreshFeed = React.useCallback(async () => {
    try {
      const dash = await getAdminDashboardAction();
      if (dash.ok) {
        setRecentCheckIns(dash.data.recentCheckIns);
      }
    } catch {
      // Ignore background feed refresh error
    }
  }, []);

  const runCheckIn = React.useCallback(
    async (identifier: string, method: CheckInMethod) => {
      const trimmed = identifier.trim();
      if (!trimmed) return;

      clearAutoResetTimer();
      setIsCheckingIn(true);
      setLookupError(null);

      try {
        const res = await performCheckInAction({
          identifier: trimmed,
          method,
        });

        if (!res.ok) {
          setLookupError(res.error);
          if (soundEnabled) playErrorTone();
          return;
        }

        setResult(res.data);

        if (res.data.outcome === "ALLOWED") {
          if (soundEnabled) playSuccessChime();
          setQuery("");
          setMatches([]);
          void refreshFeed();
          router.refresh();

          autoResetTimerRef.current = window.setTimeout(() => {
            setResult(null);
            focusScannerInput();
          }, 4000);
        } else if (res.data.outcome === "BLOCKED") {
          if (soundEnabled) playErrorTone();
        } else {
          // COOLDOWN
          if (soundEnabled) playSuccessChime();
        }
      } catch {
        setLookupError(
          "Network error while verifying check-in. Please try again."
        );
        if (soundEnabled) playErrorTone();
      } finally {
        setIsCheckingIn(false);
        if (inputMode === "usb") {
          focusScannerInput();
        }
      }
    },
    [
      clearAutoResetTimer,
      soundEnabled,
      refreshFeed,
      router,
      focusScannerInput,
      inputMode,
    ]
  );

  // Debounced manual lookup when typing non-exact queries
  React.useEffect(() => {
    if (inputMode !== "usb") return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await lookupMemberForCheckInAction(trimmed);
        if (!cancelled && res.ok) {
          setMatches(res.data);
        }
      } catch {
        // Ignore transient search errors while typing
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, inputMode]);

  // Camera QR scanner lifecycle using html5-qrcode
  React.useEffect(() => {
    if (inputMode !== "camera") {
      return;
    }

    let isDisposed = false;
    let html5QrCode: {
      stop: () => Promise<void>;
      clear: () => void;
    } | null = null;

    async function startScanner() {
      await Promise.resolve();
      if (isDisposed) return;
      setCameraStatus("starting");
      setCameraError(null);

      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        if (isDisposed) return;

        const scanner = new Html5Qrcode("gymflow-qr-reader");
        html5QrCode = scanner;

        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            const clean = decodedText.trim();
            if (!clean) return;
            const now = Date.now();
            if (
              lastCameraScanRef.current &&
              lastCameraScanRef.current.code === clean &&
              now - lastCameraScanRef.current.at < 3000
            ) {
              return;
            }
            lastCameraScanRef.current = { code: clean, at: now };
            void runCheckIn(clean, "QR");
          },
          () => {
            // Ignore per-frame decode misses
          }
        );

        if (!isDisposed) {
          setCameraStatus("active");
        }
      } catch (err) {
        if (!isDisposed) {
          setCameraStatus("error");
          setCameraError(
            err instanceof Error
              ? err.message
              : "Camera access denied or unavailable. Use USB / Manual search."
          );
        }
      }
    }

    void startScanner();

    return () => {
      isDisposed = true;
      if (html5QrCode) {
        void html5QrCode
          .stop()
          .then(() => html5QrCode?.clear())
          .catch(() => undefined);
      }
    };
  }, [inputMode, runCheckIn]);

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isCheckingIn) return;

    // USB QR wedge scanners send exact GYM-XXXX (or UUID) followed by Enter
    if (GYM_ID_EXACT_REGEX.test(trimmed) || UUID_EXACT_REGEX.test(trimmed)) {
      await runCheckIn(trimmed, "QR");
      return;
    }

    // Manual name/contact lookup on Enter
    setIsSearching(true);
    setLookupError(null);
    try {
      const res = await lookupMemberForCheckInAction(trimmed);
      if (!res.ok) {
        setLookupError(res.error);
        return;
      }
      setMatches(res.data);
      if (res.data.length === 0) {
        setLookupError(`No members found matching "${trimmed}".`);
      } else if (res.data.length === 1) {
        await runCheckIn(res.data[0].id, "MANUAL");
      }
    } catch {
      setLookupError("Failed to search members. Please try again.");
    } finally {
      setIsSearching(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Sound Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Front-Desk Check-In Station
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Scan a Member QR ID with a USB/camera scanner or look up by name.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={() => setSoundEnabled((prev) => !prev)}
          aria-pressed={soundEnabled}
          className="self-start sm:self-auto"
        >
          {soundEnabled ? (
            <>
              <Volume2 className="h-4 w-4 text-emerald-600" />
              <span>Sound Cue: ON</span>
            </>
          ) : (
            <>
              <VolumeX className="h-4 w-4 text-slate-500" />
              <span>Sound Cue: Muted</span>
            </>
          )}
        </Button>
      </div>

      {/* Main Split 2-Column Front Desk Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Input Panel (5 cols) */}
        <Card className="lg:col-span-5 order-2 lg:order-1">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-emerald-600" />
              <span>Scanner &amp; Lookup</span>
            </CardTitle>
            <CardDescription>
              Keep cursor in the Gym ID field for instant USB QR scans.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <Tabs
              value={inputMode}
              onValueChange={(v) => {
                const next = v === "camera" ? "camera" : "usb";
                setInputMode(next);
                if (next === "usb") {
                  setCameraStatus("idle");
                }
              }}
            >
              <TabsList aria-label="Check-in input method">
                <TabsTrigger value="usb">
                  <Keyboard className="h-4 w-4" />
                  <span>USB / Manual</span>
                </TabsTrigger>
                <TabsTrigger value="camera">
                  <Camera className="h-4 w-4" />
                  <span>Camera QR</span>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="usb" className="space-y-4">
                <form onSubmit={handleFormSubmit} className="space-y-2">
                  <Label htmlFor="checkin-identifier">
                    Scan Gym ID or Search Name
                  </Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                      />
                      <Input
                        ref={scannerInputRef}
                        id="checkin-identifier"
                        value={query}
                        onChange={(e) => {
                          clearAutoResetTimer();
                          const nextVal = e.target.value;
                          setQuery(nextVal);
                          if (nextVal.trim().length < 2) {
                            setMatches([]);
                          }
                          if (lookupError) setLookupError(null);
                        }}
                        placeholder="GYM-0001 or member name…"
                        autoComplete="off"
                        spellCheck={false}
                        className="pl-9 font-mono text-base sm:text-sm"
                        disabled={isCheckingIn}
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isCheckingIn || !query.trim()}
                    >
                      {isCheckingIn ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <span>Go</span>
                      )}
                    </Button>
                  </div>
                  <p className="text-xs text-slate-500">
                    USB scanners submit <span className="font-mono">GYM-XXXX</span>{" "}
                    automatically on Enter.
                  </p>
                </form>

                {lookupError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                    <span>{lookupError}</span>
                  </div>
                )}

                {/* Quick Match Results */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <span>Quick Match Results</span>
                    {isSearching && (
                      <span className="inline-flex items-center gap-1 text-slate-500 normal-case font-normal">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Searching…
                      </span>
                    )}
                  </div>

                  {matches.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                      Type at least 2 characters to search by name, Gym ID, or
                      phone number.
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden max-h-80 overflow-y-auto">
                      {matches.map((member) => (
                        <li
                          key={member.id}
                          className="flex items-center justify-between gap-2.5 p-3 hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MemberAvatar
                              fullName={member.fullName}
                              photoUrl={member.photoUrl}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {member.fullName}
                              </p>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="font-mono text-xs text-slate-600">
                                  {member.gymId}
                                </span>
                                <StatusBadge
                                  status={resolveMemberDisplayStatus(member)}
                                />
                              </div>
                            </div>
                          </div>

                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={isCheckingIn}
                            onClick={() => runCheckIn(member.id, "MANUAL")}
                            className="shrink-0 min-h-[44px]"
                          >
                            Check In
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="camera" className="space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-900 p-3 text-white">
                  <div
                    id="gymflow-qr-reader"
                    className="w-full overflow-hidden rounded-lg bg-slate-950 min-h-[240px]"
                  />
                  <div className="mt-2.5 flex items-center justify-between text-xs text-slate-300">
                    <span>
                      {cameraStatus === "starting" && "Starting camera…"}
                      {cameraStatus === "active" &&
                        "Camera ready — hold Member QR inside frame"}
                      {cameraStatus === "error" && "Camera unavailable"}
                      {cameraStatus === "idle" && "Camera standby"}
                    </span>
                    {isCheckingIn && (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Verifying…
                      </span>
                    )}
                  </div>
                </div>

                {cameraError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
                  >
                    {cameraError}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* Right: Verification & Result Stage (7 cols) */}
        <div
          role="status"
          aria-live="assertive"
          className="lg:col-span-7 order-1 lg:order-2"
        >
          {!result ? (
            <Card className="border-dashed border-2 border-slate-200 bg-white">
              <CardContent className="p-8 sm:p-12 flex flex-col items-center justify-center text-center space-y-3">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                  <QrCode className="h-8 w-8" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Ready for Next Check-In
                </h2>
                <p className="text-sm text-slate-500 max-w-md">
                  Scan a member&rsquo;s Digital QR ID or select a member from
                  Quick Match Results to verify live subscription status.
                </p>
              </CardContent>
            </Card>
          ) : (
            <VerificationResultCard
              result={result}
              isCheckingIn={isCheckingIn}
              onRenew={() => setRenewMember(result.member)}
              onUnfreeze={() => setUnfreezeMember(result.member)}
              onClear={() => {
                clearAutoResetTimer();
                setResult(null);
                focusScannerInput();
              }}
            />
          )}
        </div>
      </div>

      {/* Today's Live Check-In Feed */}
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle>Today&rsquo;s Live Check-In Feed</CardTitle>
            <CardDescription>
              Most recent verified entries across QR, Manual, and Walk-Ins (PHT)
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refreshFeed()}
          >
            Refresh
          </Button>
        </CardHeader>
        <CardContent>
          {recentCheckIns.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              No check-ins logged yet today.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentCheckIns.map((entry) => (
                <li
                  key={`${entry.type}-${entry.id}`}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {entry.label}
                    </p>
                    <p className="truncate font-mono text-xs text-slate-500">
                      {entry.subLabel}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <Badge
                      variant={
                        entry.method === "WALK_IN"
                          ? "amber"
                          : entry.method === "QR"
                            ? "emerald"
                            : "slate"
                      }
                    >
                      {entry.method === "WALK_IN" ? "WALK-IN" : entry.method}
                    </Badge>
                    <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatManilaDateTime(entry.occurredAt)} PHT
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Inline Remediation Modals */}
      <RenewMembershipModal
        open={Boolean(renewMember)}
        onOpenChange={(next) => {
          if (!next) setRenewMember(null);
        }}
        member={renewMember}
        initialPlans={membershipPlans}
        onRenewed={async ({ member, receipt }) => {
          setReceiptToShow(receipt);
          await runCheckIn(member.id, "MANUAL");
        }}
      />

      <UnfreezeMembershipModal
        open={Boolean(unfreezeMember)}
        onOpenChange={(next) => {
          if (!next) setUnfreezeMember(null);
        }}
        member={unfreezeMember}
        onUnfrozen={async (updatedMember) => {
          await runCheckIn(updatedMember.id, "MANUAL");
        }}
      />

      <ReceiptModal
        open={Boolean(receiptToShow)}
        onOpenChange={(next) => {
          if (!next) setReceiptToShow(null);
        }}
        receipt={receiptToShow}
      />
    </div>
  );
}

function formatMinutesAgo(isoString: string): string {
  const mins = Math.max(
    0,
    Math.round((Date.now() - new Date(isoString).getTime()) / 60_000)
  );
  if (mins < 1) return "just now";
  if (mins === 1) return "1 min ago";
  return `${mins} mins ago`;
}

function VerificationResultCard({
  result: current,
  isCheckingIn: busy,
  onRenew,
  onUnfreeze,
  onClear,
}: {
  result: CheckInResultDTO;
  isCheckingIn: boolean;
  onRenew: () => void;
  onUnfreeze: () => void;
  onClear: () => void;
}) {
  const member = current.member;
  const displayStatus = resolveMemberDisplayStatus(member);

  const containerTone =
    current.outcome === "ALLOWED"
      ? "border-2 border-emerald-500 bg-emerald-50 text-emerald-950"
      : current.outcome === "COOLDOWN"
        ? "border-2 border-amber-400 bg-amber-50 text-amber-950"
        : current.reason === "EXPIRED"
          ? "border-2 border-red-600 bg-red-50 text-red-950"
          : current.reason === "FROZEN"
            ? "border-2 border-amber-500 bg-amber-50 text-amber-950"
            : "border-2 border-slate-400 bg-slate-100 text-slate-900";

  return (
    <div className={`rounded-2xl p-5 sm:p-6 shadow-sm space-y-5 ${containerTone}`}>
      {/* Member Identity Row */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-white rounded-xl border border-slate-200/80 p-4">
        <MemberAvatar
          fullName={member.fullName}
          photoUrl={member.photoUrl}
          size="xl"
          className="mx-auto sm:mx-0"
        />
        <div className="min-w-0 flex-1 text-center sm:text-left space-y-1">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900 truncate">
              {member.fullName}
            </h2>
            <StatusBadge status={displayStatus} />
          </div>
          <p className="font-mono text-sm font-bold text-slate-700">
            {member.gymId}
          </p>
          {member.currentMembership ? (
            <p className="text-xs text-slate-600 tabular-nums">
              Plan:{" "}
              <span className="font-semibold text-slate-800">
                {member.currentMembership.planName}
              </span>{" "}
              &middot;{" "}
              {member.status === "FROZEN" ? (
                <>
                  Banked:{" "}
                  <span className="font-bold text-amber-800">
                    {member.currentMembership.frozenRemainingDays ?? 0} days
                  </span>
                </>
              ) : (
                <>
                  Exp:{" "}
                  <span className="font-semibold">
                    {formatManilaDate(member.currentMembership.endDate)}
                  </span>{" "}
                  ({member.currentMembership.daysRemaining}d left)
                </>
              )}
            </p>
          ) : (
            <p className="text-xs text-slate-500">No active subscription</p>
          )}
        </div>
        <Link
          href={`/admin/members/${member.id}`}
          className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline self-center sm:self-start shrink-0"
        >
          View Profile
        </Link>
      </div>

      {/* Outcome Banner */}
      {current.outcome === "ALLOWED" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-600 mt-0.5" />
            <div>
              <p className="text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-emerald-900">
                Check-In Granted
              </p>
              <p className="text-sm font-medium text-emerald-800 tabular-nums">
                {formatManilaDateTime(current.checkedInAt)} PHT &middot;
                Method: {current.method} &middot; Auto-ready in 4s
              </p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onClear}>
            Next Scan
          </Button>
        </div>
      )}

      {current.outcome === "COOLDOWN" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Clock className="h-8 w-8 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-amber-900">
                Already Checked In Today
              </p>
              <p className="text-sm font-medium text-amber-900 tabular-nums">
                Last check-in at {formatManilaDateTime(current.priorCheckedInAt)}{" "}
                ({formatMinutesAgo(current.priorCheckedInAt)}). No duplicate
                entry recorded ({current.cooldownMinutes}m cooldown).
              </p>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={onClear}>
            Clear
          </Button>
        </div>
      )}

      {current.outcome === "BLOCKED" && current.reason === "EXPIRED" && (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <XCircle className="h-8 w-8 shrink-0 text-red-600 mt-0.5" />
            <div>
              <p className="text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-red-900">
                Check-In Blocked — Membership Expired
              </p>
              <p className="text-sm font-medium text-red-800 tabular-nums">
                {member.currentMembership
                  ? `Expired on ${formatManilaDate(member.currentMembership.endDate)}.`
                  : "Membership has expired."}{" "}
                Renew now to allow entry.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="destructive"
              size="md"
              disabled={busy}
              onClick={onRenew}
            >
              <CalendarPlus className="h-4 w-4" />
              <span>Renew Now</span>
            </Button>
            <Button type="button" variant="outline" size="md" onClick={onClear}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {current.outcome === "BLOCKED" && current.reason === "FROZEN" && (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <Snowflake className="h-8 w-8 shrink-0 text-amber-700 mt-0.5" />
            <div>
              <p className="text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-amber-950">
                Check-In Blocked — Membership Frozen
              </p>
              <p className="text-sm font-medium text-amber-900 tabular-nums">
                Banked Remaining Days:{" "}
                <span className="font-bold">
                  {member.currentMembership?.frozenRemainingDays ?? 0} days
                </span>
                . Unfreeze &amp; resume to check in immediately.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="amber"
              size="md"
              disabled={busy}
              onClick={onUnfreeze}
            >
              <PlayCircle className="h-4 w-4" />
              <span>Unfreeze &amp; Resume</span>
            </Button>
            <Button type="button" variant="outline" size="md" onClick={onClear}>
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {current.outcome === "BLOCKED" && current.reason === "INACTIVE" && (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <Archive className="h-8 w-8 shrink-0 text-slate-600 mt-0.5" />
            <div>
              <p className="text-xl sm:text-2xl font-extrabold uppercase tracking-wide text-slate-900">
                Check-In Blocked — Account Inactive
              </p>
              <p className="text-sm font-medium text-slate-700">
                This member profile is archived. Reactivate their account from
                their profile if they are returning.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={`/admin/members/${member.id}`}
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Open Member Profile
            </Link>
            <Button type="button" variant="outline" size="md" onClick={onClear}>
              Dismiss
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
