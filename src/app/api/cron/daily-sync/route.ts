import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { runDailySync } from "@/lib/services/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

function isAuthorizedCronRequest(authHeader: string | null): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret || !authHeader) {
    return false;
  }

  const expected = `Bearer ${cronSecret}`;
  const actualBuf = Buffer.from(authHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");

  if (actualBuf.byteLength !== expectedBuf.byteLength) {
    return false;
  }

  return timingSafeEqual(actualBuf, expectedBuf);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authHeader = request.headers.get("authorization");
  if (!isAuthorizedCronRequest(authHeader)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runDailySync();
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (err) {
    console.error("[Cron Daily Sync Error]", err);
    return NextResponse.json(
      { ok: false, error: "Daily sync execution failed." },
      { status: 500 }
    );
  }
}
