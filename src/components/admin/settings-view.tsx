"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Loader2,
  Save,
  Settings,
  ShieldCheck,
} from "lucide-react";

import { updateGymSettingsAction } from "@/actions/settings";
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
import type { GymSettingsDTO } from "@/types/contracts";

export interface SettingsViewProps {
  initialSettings: GymSettingsDTO;
}

export function SettingsView({ initialSettings }: SettingsViewProps) {
  const router = useRouter();
  const [gymName, setGymName] = React.useState(initialSettings.gymName);
  const [gymAddress, setGymAddress] = React.useState(
    initialSettings.gymAddress
  );
  const [gymContact, setGymContact] = React.useState(
    initialSettings.gymContact
  );
  const [expiringSoonDays, setExpiringSoonDays] = React.useState(
    String(initialSettings.expiringSoonDays)
  );
  const [checkinCooldownMinutes, setCheckinCooldownMinutes] = React.useState(
    String(initialSettings.checkinCooldownMinutes)
  );

  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [savedNotice, setSavedNotice] = React.useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = React.useState(false);
  const [backupError, setBackupError] = React.useState<string | null>(null);

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving) return;

    const expDays = Number.parseInt(expiringSoonDays, 10);
    const cooldownMins = Number.parseInt(checkinCooldownMinutes, 10);

    if (!Number.isFinite(expDays) || expDays < 3 || expDays > 7) {
      setError("Expiring Soon threshold must be between 3 and 7 days.");
      return;
    }

    if (
      !Number.isFinite(cooldownMins) ||
      cooldownMins < 1 ||
      cooldownMins > 120
    ) {
      setError("Check-In cooldown must be between 1 and 120 minutes.");
      return;
    }

    setIsSaving(true);
    setError(null);
    setSavedNotice(false);
    try {
      const res = await updateGymSettingsAction({
        gymName: gymName.trim(),
        gymAddress: gymAddress.trim(),
        gymContact: gymContact.trim(),
        expiringSoonDays: expDays,
        checkinCooldownMinutes: cooldownMins,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setSavedNotice(true);
      router.refresh();
    } catch {
      setError("Failed to save settings. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDownloadBackup() {
    if (isDownloadingBackup) return;
    setIsDownloadingBackup(true);
    setBackupError(null);
    try {
      const response = await fetch("/api/backup/export?format=json", {
        method: "GET",
        credentials: "same-origin",
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setBackupError(body.error ?? "Failed to download backup export.");
        return;
      }

      const disposition = response.headers.get("Content-Disposition") ?? "";
      const filenameMatch = disposition.match(/filename="([^"]+)"/);
      const filename = filenameMatch?.[1] ?? "gymflow-backup.json";

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setBackupError("Network error while exporting backup file.");
    } finally {
      setIsDownloadingBackup(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Settings &amp; Backups
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Manage gym branding on receipts/QR cards, operational thresholds, and
          offline JSON backups.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Card 1: Gym Configuration */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="h-5 w-5 text-emerald-600" />
              <span>Gym Info &amp; Operational Rules</span>
            </CardTitle>
            <CardDescription>
              Displayed on official payment receipts, digital ID cards, and
              check-in enforcement.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSaveSettings} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {savedNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
                  <span>Gym settings saved successfully.</span>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="set-gym-name">Gym Name</Label>
                <Input
                  id="set-gym-name"
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  maxLength={120}
                  disabled={isSaving}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-gym-address">Gym Address</Label>
                <Input
                  id="set-gym-address"
                  value={gymAddress}
                  onChange={(e) => setGymAddress(e.target.value)}
                  placeholder="123 Sample St., Manila…"
                  maxLength={300}
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="set-gym-contact">Gym Contact</Label>
                <Input
                  id="set-gym-contact"
                  value={gymContact}
                  onChange={(e) => setGymContact(e.target.value)}
                  placeholder="0917 123 4567"
                  maxLength={100}
                  disabled={isSaving}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div className="space-y-1.5">
                  <Label htmlFor="set-expiring-days">
                    Expiring Soon Window (Days)
                  </Label>
                  <Input
                    id="set-expiring-days"
                    type="number"
                    min={3}
                    max={7}
                    value={expiringSoonDays}
                    onChange={(e) => setExpiringSoonDays(e.target.value)}
                    disabled={isSaving}
                    required
                  />
                  <p className="text-xs text-slate-500">
                    Allowed range: 3 to 7 days (default: 5).
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="set-cooldown-mins">
                    Check-In Cooldown (Minutes)
                  </Label>
                  <Input
                    id="set-cooldown-mins"
                    type="number"
                    min={1}
                    max={120}
                    value={checkinCooldownMinutes}
                    onChange={(e) => setCheckinCooldownMinutes(e.target.value)}
                    disabled={isSaving}
                    required
                  />
                  <p className="text-xs text-slate-500">
                    Prevents duplicate scans within 1&ndash;120 minutes
                    (default: 10).
                  </p>
                </div>
              </div>

              <div className="pt-2 flex justify-end">
                <Button type="submit" variant="primary" disabled={isSaving}>
                  {isSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      <span>Save Configuration</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Card 2: Full Offline Data Backup */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <DatabaseBackup className="h-5 w-5 text-emerald-600" />
              <span>Offline Data Backup</span>
            </CardTitle>
            <CardDescription>
              Download a full JSON snapshot of all gym records for offline
              archiving.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-700 leading-relaxed">
              <p className="font-semibold text-slate-900">
                Included Tables (10):
              </p>
              <p>
                <span className="font-mono">gym_settings</span>,{" "}
                <span className="font-mono">plans</span>,{" "}
                <span className="font-mono">users</span>,{" "}
                <span className="font-mono">members</span>,{" "}
                <span className="font-mono">memberships</span>,{" "}
                <span className="font-mono">attendance_logs</span>,{" "}
                <span className="font-mono">walk_in_logs</span>,{" "}
                <span className="font-mono">payments</span>,{" "}
                <span className="font-mono">notifications</span>, and{" "}
                <span className="font-mono">audit_logs</span>.
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 flex items-start gap-2.5 text-xs text-emerald-950">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
              <p className="font-medium leading-relaxed">
                Security Notice: Password hashes are excluded from all backup
                exports. Every backup download is recorded in the Audit Trail.
              </p>
            </div>

            {backupError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <span>{backupError}</span>
              </div>
            )}

            <Button
              type="button"
              variant="secondary"
              size="lg"
              disabled={isDownloadingBackup}
              onClick={handleDownloadBackup}
              className="w-full"
            >
              {isDownloadingBackup ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Preparing Backup…</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>Download Full JSON Backup</span>
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
