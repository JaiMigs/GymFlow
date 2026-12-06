"use client";

import * as React from "react";
import { Lock, User } from "lucide-react";

import { changePasswordAction } from "@/actions/auth";
import { LogoutButton } from "@/components/shared/logout-button";
import { MemberAvatar } from "@/components/shared/member-avatar";
import {
  resolveMemberDisplayStatus,
  StatusBadge,
} from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatManilaDate } from "@/lib/date";
import type { MemberListItemDTO } from "@/types/contracts";

export function MemberProfileClient({ member }: { member: MemberListItemDTO }) {
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    const res = await changePasswordAction({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!res.ok) {
      setMessage({ type: "error", text: res.error });
    } else {
      setMessage({ type: "success", text: "Password updated successfully." });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
    setSaving(false);
  }

  const displayStatus = resolveMemberDisplayStatus(member);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile & Security
        </h1>
        <p className="text-sm text-slate-600">
          View your gym profile and manage your account password.
        </p>
      </div>

      {/* View-Only Profile Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4 text-emerald-600" />
              Member Details
            </CardTitle>
            <StatusBadge status={displayStatus} />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3.5">
            <MemberAvatar
              fullName={member.fullName}
              photoUrl={member.photoUrl}
              size="lg"
            />
            <div className="min-w-0">
              <p className="truncate text-base font-bold text-slate-900">
                {member.fullName}
              </p>
              <p className="font-mono text-sm font-semibold text-emerald-700">
                {member.gymId}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-slate-100 p-3">
              <p className="text-xs font-medium text-slate-500">Contact Number</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {member.contactNumber}
              </p>
            </div>
            <div className="rounded-lg bg-slate-100 p-3">
              <p className="text-xs font-medium text-slate-500">Date of Birth</p>
              <p className="mt-0.5 font-semibold tabular-nums text-slate-900">
                {formatManilaDate(member.dateOfBirth)}
              </p>
            </div>
            <div className="rounded-lg bg-slate-100 p-3">
              <p className="text-xs font-medium text-slate-500">Gender</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {member.gender.replace(/_/g, " ")}
              </p>
            </div>
            <div className="rounded-lg bg-slate-100 p-3">
              <p className="text-xs font-medium text-slate-500">Member Since</p>
              <p className="mt-0.5 font-semibold tabular-nums text-slate-900">
                {formatManilaDate(member.createdAt)}
              </p>
            </div>
          </div>

          <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Personal details are view-only. Please contact the front desk to
            update your name, contact number, or photo.
          </p>
        </CardContent>
      </Card>

      {/* Change Password Card */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="h-4 w-4 text-emerald-600" />
            Change Password
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {message && (
              <div
                role="alert"
                className={
                  message.type === "success"
                    ? "rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
                    : "rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                }
              >
                {message.text}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="currentPassword">Current Password</Label>
              <Input
                id="currentPassword"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="newPassword">New Password (min. 8 characters)</Label>
              <Input
                id="newPassword"
                type="password"
                required
                minLength={8}
                maxLength={72}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirm New Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                required
                minLength={8}
                maxLength={72}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>

            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? "Updating Password..." : "Update Password"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Mobile Logout Action */}
      <Card>
        <CardContent className="flex items-center justify-between p-4">
          <div className="text-sm">
            <p className="font-semibold text-slate-900">Sign Out</p>
            <p className="text-xs text-slate-500">
              Log out of your GymFlow session on this device.
            </p>
          </div>
          <LogoutButton variant="destructive" size="sm" />
        </CardContent>
      </Card>
    </div>
  );
}
