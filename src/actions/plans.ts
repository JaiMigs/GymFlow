"use server";

import { and, asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { plans } from "@/db/schema";
import {
  handleActionError,
  isPgErrorCode,
  validationError,
} from "@/lib/action-utils";
import { requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/services/audit";
import type { ActionResult, PlanDTO, PlanType } from "@/types/contracts";
import { PLAN_TYPES } from "@/types/database";

function mapPlanToDTO(row: typeof plans.$inferSelect): PlanDTO {
  return {
    id: row.id,
    name: row.name,
    planType: row.planType,
    price: row.price,
    durationDays: row.durationDays,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parsePositivePrice(raw: string | number): string | null {
  const num = typeof raw === "number" ? raw : Number(raw.trim());
  if (!Number.isFinite(num) || num <= 0 || num > 99_999_999.99) {
    return null;
  }
  return num.toFixed(2);
}

const createPlanSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Plan name must be at least 2 characters.")
    .max(100, "Plan name must not exceed 100 characters."),
  planType: z.enum(PLAN_TYPES),
  price: z.union([z.string(), z.number()]),
  durationDays: z.number().int().nullable(),
});

const updatePlanSchema = z.object({
  planId: z.string().uuid("Invalid plan ID."),
  name: z
    .string()
    .trim()
    .min(2, "Plan name must be at least 2 characters.")
    .max(100, "Plan name must not exceed 100 characters."),
  price: z.union([z.string(), z.number()]),
  durationDays: z.number().int().nullable(),
});

const uuidSchema = z.string().uuid("Invalid plan ID.");

/**
 * Lists membership and walk-in plans ordered by type, price, and name.
 */
export async function getPlansAction(opts?: {
  planType?: PlanType;
  activeOnly?: boolean;
}): Promise<ActionResult<PlanDTO[]>> {
  try {
    await requireAdmin();

    const conditions = [];
    if (opts?.planType) {
      conditions.push(eq(plans.planType, opts.planType));
    }
    if (opts?.activeOnly) {
      conditions.push(eq(plans.isActive, true));
    }

    const rows = await db
      .select()
      .from(plans)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(plans.planType), asc(plans.price), asc(plans.name));

    return { ok: true, data: rows.map(mapPlanToDTO) };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Creates a new configurable Membership or Walk-in plan.
 */
export async function createPlanAction(input: {
  name: string;
  planType: PlanType;
  price: string | number;
  durationDays: number | null;
}): Promise<ActionResult<PlanDTO>> {
  try {
    const admin = await requireAdmin();

    const parsed = createPlanSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { name, planType, price, durationDays } = parsed.data;
    const formattedPrice = parsePositivePrice(price);
    if (!formattedPrice) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Price must be a valid amount greater than ₱0.00.",
        fieldErrors: { price: ["Price must be greater than 0."] },
      };
    }

    if (planType === "MEMBERSHIP") {
      if (durationDays === null || durationDays <= 0 || durationDays > 3650) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          error:
            "Membership plans require a duration between 1 and 3,650 days.",
          fieldErrors: {
            durationDays: ["Duration must be between 1 and 3,650 days."],
          },
        };
      }
    } else if (durationDays !== null) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Walk-in plans cannot have a duration in days.",
        fieldErrors: { durationDays: ["Walk-in plans must not set duration."] },
      };
    }

    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(plans)
        .values({
          name,
          planType,
          price: formattedPrice,
          durationDays: planType === "MEMBERSHIP" ? durationDays : null,
          isActive: true,
        })
        .returning();

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "PLAN_CREATED",
        entityType: "PLAN",
        entityId: row.id,
        details: {
          name: row.name,
          planType: row.planType,
          price: row.price,
          durationDays: row.durationDays,
        },
      });

      return row;
    });

    revalidatePath("/admin/plans");
    revalidatePath("/admin/members");
    revalidatePath("/admin/walk-ins");

    return { ok: true, data: mapPlanToDTO(created) };
  } catch (err) {
    if (isPgErrorCode(err, "23505")) {
      return {
        ok: false,
        code: "CONFLICT",
        error: "A plan with this name already exists.",
        fieldErrors: { name: ["A plan with this name already exists."] },
      };
    }
    return handleActionError(err);
  }
}

/**
 * Updates an existing plan's name, price, and duration (for membership plans).
 */
export async function updatePlanAction(input: {
  planId: string;
  name: string;
  price: string | number;
  durationDays: number | null;
}): Promise<ActionResult<PlanDTO>> {
  try {
    const admin = await requireAdmin();

    const parsed = updatePlanSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const { planId, name, price, durationDays } = parsed.data;
    const formattedPrice = parsePositivePrice(price);
    if (!formattedPrice) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Price must be a valid amount greater than ₱0.00.",
        fieldErrors: { price: ["Price must be greater than 0."] },
      };
    }

    const [existing] = await db
      .select()
      .from(plans)
      .where(eq(plans.id, planId))
      .limit(1);

    if (!existing) {
      return { ok: false, code: "NOT_FOUND", error: "Plan not found." };
    }

    if (existing.planType === "MEMBERSHIP") {
      if (durationDays === null || durationDays <= 0 || durationDays > 3650) {
        return {
          ok: false,
          code: "VALIDATION_ERROR",
          error:
            "Membership plans require a duration between 1 and 3,650 days.",
          fieldErrors: {
            durationDays: ["Duration must be between 1 and 3,650 days."],
          },
        };
      }
    } else if (durationDays !== null) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Walk-in plans cannot have a duration in days.",
        fieldErrors: { durationDays: ["Walk-in plans must not set duration."] },
      };
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(plans)
        .set({
          name,
          price: formattedPrice,
          durationDays: existing.planType === "MEMBERSHIP" ? durationDays : null,
          updatedAt: new Date(),
        })
        .where(eq(plans.id, planId))
        .returning();

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "PLAN_UPDATED",
        entityType: "PLAN",
        entityId: row.id,
        details: {
          previousName: existing.name,
          name: row.name,
          previousPrice: existing.price,
          price: row.price,
          previousDurationDays: existing.durationDays,
          durationDays: row.durationDays,
        },
      });

      return row;
    });

    revalidatePath("/admin/plans");
    revalidatePath("/admin/members");
    revalidatePath("/admin/walk-ins");

    return { ok: true, data: mapPlanToDTO(updated) };
  } catch (err) {
    if (isPgErrorCode(err, "23505")) {
      return {
        ok: false,
        code: "CONFLICT",
        error: "A plan with this name already exists.",
        fieldErrors: { name: ["A plan with this name already exists."] },
      };
    }
    return handleActionError(err);
  }
}

/**
 * Toggles a plan's `is_active` availability without affecting historical records.
 */
export async function togglePlanActiveAction(
  planId: string
): Promise<ActionResult<PlanDTO>> {
  try {
    const admin = await requireAdmin();

    const parsedId = uuidSchema.safeParse(planId);
    if (!parsedId.success) {
      return validationError(parsedId.error);
    }

    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(plans)
        .where(eq(plans.id, parsedId.data))
        .limit(1);

      if (!existing) {
        return null;
      }

      const [updated] = await tx
        .update(plans)
        .set({
          isActive: !existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(plans.id, existing.id))
        .returning();

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "PLAN_TOGGLED",
        entityType: "PLAN",
        entityId: updated.id,
        details: {
          name: updated.name,
          isActive: updated.isActive,
        },
      });

      return updated;
    });

    if (!result) {
      return { ok: false, code: "NOT_FOUND", error: "Plan not found." };
    }

    revalidatePath("/admin/plans");
    revalidatePath("/admin/members");
    revalidatePath("/admin/walk-ins");

    return { ok: true, data: mapPlanToDTO(result) };
  } catch (err) {
    return handleActionError(err);
  }
}
