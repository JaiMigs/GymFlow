"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Edit3,
  Loader2,
  Plus,
  Power,
  Tags,
} from "lucide-react";

import {
  createPlanAction,
  togglePlanActiveAction,
  updatePlanAction,
} from "@/actions/plans";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableWrapper,
} from "@/components/ui/table";
import { formatPhp } from "@/lib/date";
import type { PlanDTO, PlanType } from "@/types/contracts";

export interface PlansManagerProps {
  initialPlans: PlanDTO[];
}

export function PlansManager({ initialPlans }: PlansManagerProps) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingPlan, setEditingPlan] = React.useState<PlanDTO | null>(null);
  const [togglingId, setTogglingId] = React.useState<string | null>(null);
  const [pageError, setPageError] = React.useState<string | null>(null);

  const membershipPlans = initialPlans.filter(
    (p) => p.planType === "MEMBERSHIP"
  );
  const walkInPlans = initialPlans.filter((p) => p.planType === "WALK_IN");

  async function handleToggle(plan: PlanDTO) {
    if (togglingId) return;
    setTogglingId(plan.id);
    setPageError(null);
    try {
      const res = await togglePlanActiveAction(plan.id);
      if (!res.ok) {
        setPageError(res.error);
        return;
      }
      router.refresh();
    } catch {
      setPageError("Failed to toggle plan availability.");
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Plans &amp; Pricing
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Configure Membership subscriptions and Walk-In rates. Changes do not
            alter past payment snapshots.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          onClick={() => setCreateOpen(true)}
        >
          <Plus className="h-4 w-4" />
          <span>Create Plan</span>
        </Button>
      </div>

      {pageError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
          <span>{pageError}</span>
        </div>
      )}

      {/* Membership Plans */}
      <PlanSection
        title="Membership Plans"
        description="Subscription plans with fixed calendar-day durations."
        plans={membershipPlans}
        togglingId={togglingId}
        onEdit={setEditingPlan}
        onToggle={handleToggle}
      />

      {/* Walk-In Plans */}
      <PlanSection
        title="Walk-In Rates"
        description="Single-visit guest rates used in Quick Walk-In entry."
        plans={walkInPlans}
        togglingId={togglingId}
        onEdit={setEditingPlan}
        onToggle={handleToggle}
      />

      <CreatePlanModal open={createOpen} onOpenChange={setCreateOpen} />
      <EditPlanModal
        open={Boolean(editingPlan)}
        onOpenChange={(next) => {
          if (!next) setEditingPlan(null);
        }}
        plan={editingPlan}
      />
    </div>
  );
}

function PlanSection({
  title,
  description,
  plans,
  togglingId,
  onEdit,
  onToggle,
}: {
  title: string;
  description: string;
  plans: PlanDTO[];
  togglingId: string | null;
  onEdit: (plan: PlanDTO) => void;
  onToggle: (plan: PlanDTO) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Tags className="h-4 w-4 text-emerald-600" />
          <span>{title}</span>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {plans.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            No plans configured in this category yet.
          </p>
        ) : (
          <TableWrapper>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Plan Name</TableHead>
                  <TableHead>Price (PHP)</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Availability</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plans.map((plan) => (
                  <TableRow key={plan.id}>
                    <TableCell className="font-semibold text-slate-900">
                      {plan.name}
                    </TableCell>
                    <TableCell className="tabular-nums font-bold text-slate-900">
                      {formatPhp(plan.price)}
                    </TableCell>
                    <TableCell className="tabular-nums text-slate-600">
                      {plan.planType === "MEMBERSHIP"
                        ? `${plan.durationDays} days`
                        : "Single Visit"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={plan.isActive ? "emerald" : "slate"}>
                        {plan.isActive ? "ACTIVE" : "INACTIVE"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onEdit(plan)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </Button>
                        <Button
                          type="button"
                          variant={plan.isActive ? "ghost" : "primary"}
                          size="sm"
                          disabled={togglingId === plan.id}
                          onClick={() => onToggle(plan)}
                        >
                          <Power className="h-3.5 w-3.5" />
                          <span>
                            {togglingId === plan.id
                              ? "Updating…"
                              : plan.isActive
                                ? "Deactivate"
                                : "Activate"}
                          </span>
                        </Button>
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
  );
}

function CreatePlanModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!open) return null;
  return <CreatePlanModalInner onOpenChange={onOpenChange} />;
}

function CreatePlanModalInner({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [planType, setPlanType] = React.useState<PlanType>("MEMBERSHIP");
  const [price, setPrice] = React.useState("");
  const [durationDays, setDurationDays] = React.useState("30");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    const parsedDuration =
      planType === "MEMBERSHIP" ? Number.parseInt(durationDays, 10) : null;

    if (
      planType === "MEMBERSHIP" &&
      (parsedDuration === null || !Number.isFinite(parsedDuration) || parsedDuration <= 0)
    ) {
      setError("Duration must be a whole number greater than 0 days.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await createPlanAction({
        name: name.trim(),
        planType,
        price: price.trim(),
        durationDays: parsedDuration,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      router.refresh();
    } catch {
      setError("Failed to create plan. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={true}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Create New Plan</DialogTitle>
          <DialogDescription>
            Add a new Membership subscription or Walk-In guest rate.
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

          <div className="space-y-1.5">
            <Label htmlFor="create-plan-type">Plan Type</Label>
            <Select
              id="create-plan-type"
              value={planType}
              onChange={(e) => setPlanType(e.target.value as PlanType)}
              disabled={isSubmitting}
            >
              <option value="MEMBERSHIP">Membership Subscription</option>
              <option value="WALK_IN">Walk-In Rate</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="create-plan-name">Plan Name</Label>
            <Input
              id="create-plan-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                planType === "MEMBERSHIP"
                  ? "e.g. Quarterly (90 Days)…"
                  : "e.g. Walk-in (Senior)…"
              }
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="create-plan-price">Price (PHP)</Label>
              <Input
                id="create-plan-price"
                type="number"
                step="0.01"
                min="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="500.00"
                disabled={isSubmitting}
                required
              />
            </div>

            {planType === "MEMBERSHIP" && (
              <div className="space-y-1.5">
                <Label htmlFor="create-plan-duration">Duration (Days)</Label>
                <Input
                  id="create-plan-duration"
                  type="number"
                  min="1"
                  max="3650"
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>
            )}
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
            <Button type="submit" variant="primary" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Creating…</span>
                </>
              ) : (
                <span>Create Plan</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditPlanModal({
  open,
  onOpenChange,
  plan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  plan: PlanDTO | null;
}) {
  if (!open || !plan) return null;
  return <EditPlanModalInner key={plan.id} onOpenChange={onOpenChange} plan={plan} />;
}

function EditPlanModalInner({
  onOpenChange,
  plan,
}: {
  onOpenChange: (open: boolean) => void;
  plan: PlanDTO;
}) {
  const router = useRouter();
  const [name, setName] = React.useState(plan.name);
  const [price, setPrice] = React.useState(plan.price);
  const [durationDays, setDurationDays] = React.useState(
    plan.durationDays !== null ? String(plan.durationDays) : ""
  );
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!plan || isSubmitting) return;

    const parsedDuration =
      plan.planType === "MEMBERSHIP" ? Number.parseInt(durationDays, 10) : null;

    if (
      plan.planType === "MEMBERSHIP" &&
      (parsedDuration === null ||
        !Number.isFinite(parsedDuration) ||
        parsedDuration <= 0)
    ) {
      setError("Duration must be a whole number greater than 0 days.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const res = await updatePlanAction({
        planId: plan.id,
        name: name.trim(),
        price: price.trim(),
        durationDays: parsedDuration,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      router.refresh();
    } catch {
      setError("Failed to update plan. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog
      open={true}
      onOpenChange={(next) => {
        if (!isSubmitting) onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Plan</DialogTitle>
          <DialogDescription>
            Update pricing or duration for {plan.name}. Historical receipts keep
            their original snapshot.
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

          <div className="space-y-1.5">
            <Label htmlFor="edit-plan-name">Plan Name</Label>
            <Input
              id="edit-plan-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isSubmitting}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-plan-price">Price (PHP)</Label>
              <Input
                id="edit-plan-price"
                type="number"
                step="0.01"
                min="1"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            {plan.planType === "MEMBERSHIP" && (
              <div className="space-y-1.5">
                <Label htmlFor="edit-plan-duration">Duration (Days)</Label>
                <Input
                  id="edit-plan-duration"
                  type="number"
                  min="1"
                  max="3650"
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
              </div>
            )}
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
            <Button type="submit" variant="primary" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving…</span>
                </>
              ) : (
                <span>Save Plan</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
