import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";

import { closeDb, db } from "./index";
import { gymSettings, plans, users } from "./schema";

function loadLocalEnvIfNeeded(): void {
  if (process.env.DATABASE_URL) {
    return;
  }
  const loadEnvFile = (process as NodeJS.Process & {
    loadEnvFile?: (path?: string) => void;
  }).loadEnvFile;

  if (typeof loadEnvFile !== "function") {
    return;
  }

  for (const filename of [".env.local", ".env"]) {
    const filePath = resolve(process.cwd(), filename);
    if (existsSync(filePath)) {
      try {
        loadEnvFile(filePath);
      } catch {
        // Ignore malformed or unreadable env files
      }
    }
  }
}

const DEFAULT_PLANS = [
  {
    name: "Monthly Membership",
    planType: "MEMBERSHIP" as const,
    price: "500.00",
    durationDays: 30,
    isActive: true,
  },
  {
    name: "Walk-in (Student)",
    planType: "WALK_IN" as const,
    price: "50.00",
    durationDays: null,
    isActive: true,
  },
  {
    name: "Walk-in (Adult)",
    planType: "WALK_IN" as const,
    price: "55.00",
    durationDays: null,
    isActive: true,
  },
];

export async function seedDatabase(): Promise<{
  settingsSeeded: boolean;
  plansInserted: number;
  adminCreated: boolean;
}> {
  // 1. Seed singleton gym_settings row (id = 1)
  const settingsResult = await db
    .insert(gymSettings)
    .values({
      id: 1,
      gymName: "GymFlow Fitness",
      gymAddress: "",
      gymContact: "",
      expiringSoonDays: 5,
      checkinCooldownMinutes: 10,
      nextGymIdSequence: 1,
    })
    .onConflictDoNothing({ target: gymSettings.id })
    .returning({ id: gymSettings.id });

  // 2. Seed default membership & walk-in plans
  const plansResult = await db
    .insert(plans)
    .values(DEFAULT_PLANS)
    .onConflictDoNothing({ target: plans.name })
    .returning({ id: plans.id });

  // 3. Seed initial SUPER_ADMIN if none exists
  const existingAdmin = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, "SUPER_ADMIN"))
    .limit(1);

  let adminCreated = false;
  if (existingAdmin.length === 0) {
    const username = (
      process.env.ADMIN_DEFAULT_USERNAME ||
      process.env.ADMIN_SEED_USERNAME ||
      "admin"
    ).trim();
    const password =
      process.env.ADMIN_DEFAULT_PASSWORD ||
      process.env.ADMIN_SEED_PASSWORD ||
      "GymFlowAdmin2026!";

    if (!username) {
      throw new Error("Admin seed username cannot be empty.");
    }
    if (password.length < 8 || password.length > 72) {
      throw new Error(
        "Admin seed password must be between 8 and 72 characters."
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    await db
      .insert(users)
      .values({
        username,
        passwordHash,
        role: "SUPER_ADMIN",
        mustChangePassword: true,
        isActive: true,
      })
      .onConflictDoNothing({ target: users.username });

    adminCreated = true;
  }

  return {
    settingsSeeded: settingsResult.length > 0,
    plansInserted: plansResult.length,
    adminCreated,
  };
}

const isDirectExecution =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  loadLocalEnvIfNeeded();
  seedDatabase()
    .then((summary) => {
      console.log("[GymFlow Seed] Completed:", summary);
    })
    .catch((err: unknown) => {
      console.error("[GymFlow Seed] Failed:", err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDb();
    });
}
