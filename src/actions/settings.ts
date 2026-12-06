"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { gymSettings } from "@/db/schema";
import { handleActionError, validationError } from "@/lib/action-utils";
import { requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/services/audit";
import { ensureSettingsInitialized } from "@/lib/services/sync";
import type { ActionResult, GymSettingsDTO } from "@/types/contracts";

const updateSettingsSchema = z.object({
  gymName: z
    .string()
    .trim()
    .min(1, "Gym name is required.")
    .max(120, "Gym name must not exceed 120 characters."),
  gymAddress: z
    .string()
    .trim()
    .max(300, "Gym address must not exceed 300 characters."),
  gymContact: z
    .string()
    .trim()
    .max(100, "Gym contact must not exceed 100 characters."),
  expiringSoonDays: z
    .number()
    .int("Expiring soon window must be a whole number.")
    .min(3, "Expiring soon threshold must be between 3 and 7 days.")
    .max(7, "Expiring soon threshold must be between 3 and 7 days."),
  checkinCooldownMinutes: z
    .number()
    .int("Check-in cooldown must be a whole number.")
    .min(1, "Check-in cooldown must be between 1 and 120 minutes.")
    .max(120, "Check-in cooldown must be between 1 and 120 minutes."),
});

/**
 * Fetches full gym configuration settings for Super Admin management.
 */
export async function getGymSettingsAction(): Promise<
  ActionResult<GymSettingsDTO>
> {
  try {
    await requireAdmin();
    const row = await ensureSettingsInitialized(db);

    return {
      ok: true,
      data: {
        gymName: row.gymName,
        gymAddress: row.gymAddress,
        gymContact: row.gymContact,
        expiringSoonDays: row.expiringSoonDays,
        checkinCooldownMinutes: row.checkinCooldownMinutes,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Updates gym branding, expiring-soon threshold, and check-in cooldown settings.
 */
export async function updateGymSettingsAction(
  input: GymSettingsDTO
): Promise<ActionResult<GymSettingsDTO>> {
  try {
    const admin = await requireAdmin();

    const parsed = updateSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return validationError(parsed.error);
    }

    const values = parsed.data;

    const updated = await db.transaction(async (tx) => {
      await ensureSettingsInitialized(tx);

      const [row] = await tx
        .update(gymSettings)
        .set({
          gymName: values.gymName,
          gymAddress: values.gymAddress,
          gymContact: values.gymContact,
          expiringSoonDays: values.expiringSoonDays,
          checkinCooldownMinutes: values.checkinCooldownMinutes,
          updatedAt: new Date(),
        })
        .where(eq(gymSettings.id, 1))
        .returning();

      await writeAuditLog(tx, {
        actorUserId: admin.userId,
        action: "SETTINGS_UPDATED",
        entityType: "SETTINGS",
        entityId: "1",
        details: {
          gymName: values.gymName,
          gymAddress: values.gymAddress,
          gymContact: values.gymContact,
          expiringSoonDays: values.expiringSoonDays,
          checkinCooldownMinutes: values.checkinCooldownMinutes,
        },
      });

      return row;
    });

    revalidatePath("/admin");
    revalidatePath("/admin/settings");
    revalidatePath("/admin/members");
    revalidatePath("/member");
    revalidatePath("/login");

    return {
      ok: true,
      data: {
        gymName: updated.gymName,
        gymAddress: updated.gymAddress,
        gymContact: updated.gymContact,
        expiringSoonDays: updated.expiringSoonDays,
        checkinCooldownMinutes: updated.checkinCooldownMinutes,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}

/**
 * Returns non-sensitive public gym branding info for login and receipt previews.
 */
export async function getPublicGymInfoAction(): Promise<
  ActionResult<Pick<GymSettingsDTO, "gymName" | "gymAddress" | "gymContact">>
> {
  try {
    const row = await ensureSettingsInitialized(db);
    return {
      ok: true,
      data: {
        gymName: row.gymName,
        gymAddress: row.gymAddress,
        gymContact: row.gymContact,
      },
    };
  } catch (err) {
    return handleActionError(err);
  }
}
