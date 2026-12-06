import { desc, like, sql } from "drizzle-orm";

import type { DbOrTransaction } from "@/db";
import { gymSettings, payments } from "@/db/schema";
import { getManilaCompactDate } from "@/lib/date";

/**
 * Atomically increments and claims the next sequential Gym ID (`GYM-0001`, ...).
 * Uses row-level write locking on `gym_settings (id = 1)` for gapless, collision-free IDs.
 */
export async function generateNextGymId(tx: DbOrTransaction): Promise<string> {
  const increment = async (): Promise<number | null> => {
    const updated = await tx
      .update(gymSettings)
      .set({
        nextGymIdSequence: sql`${gymSettings.nextGymIdSequence} + 1`,
        updatedAt: new Date(),
      })
      .where(sql`${gymSettings.id} = 1`)
      .returning({
        seq: sql<number>`${gymSettings.nextGymIdSequence} - 1`,
      });

    return updated[0]?.seq ?? null;
  };

  let seq = await increment();
  if (seq === null) {
    await tx
      .insert(gymSettings)
      .values({ id: 1 })
      .onConflictDoNothing({ target: gymSettings.id });
    seq = await increment();
  }

  if (seq === null) {
    throw new Error("Failed to allocate next Gym ID sequence.");
  }

  return `GYM-${String(seq).padStart(4, "0")}`;
}

/**
 * Generates a collision-free sequential daily receipt number (`RCP-YYYYMMDD-0001`)
 * protected by a PostgreSQL transaction-scoped advisory lock.
 */
export async function generateNextReceiptNumber(
  tx: DbOrTransaction,
  now: Date = new Date()
): Promise<string> {
  const ymd = getManilaCompactDate(now);
  const prefix = `RCP-${ymd}-`;
  const lockKey = `gymflow_receipt_${ymd}`;

  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

  const [latest] = await tx
    .select({ receiptNumber: payments.receiptNumber })
    .from(payments)
    .where(like(payments.receiptNumber, `${prefix}%`))
    .orderBy(
      desc(sql`char_length(${payments.receiptNumber})`),
      desc(payments.receiptNumber)
    )
    .limit(1);

  let nextSeq = 1;
  if (latest?.receiptNumber) {
    const trailing = latest.receiptNumber.split("-").pop();
    const parsed = trailing ? Number.parseInt(trailing, 10) : Number.NaN;
    if (Number.isFinite(parsed) && parsed >= 1) {
      nextSeq = parsed + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}
