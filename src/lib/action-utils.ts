import type { z } from "zod";

import { isAuthError } from "@/lib/auth";
import type { ActionResult } from "@/types/contracts";

/**
 * Formats a Zod validation error into a standardized ActionResult failure.
 */
export function validationError<T>(zodError: z.ZodError): ActionResult<T> {
  const flattened = zodError.flatten();
  const fieldErrors: Record<string, string[]> = {};

  for (const [key, messages] of Object.entries(flattened.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      fieldErrors[key] = messages.filter(
        (m): m is string => typeof m === "string"
      );
    }
  }

  const firstMessage =
    zodError.issues[0]?.message ?? "Please check the submitted fields.";

  return {
    ok: false,
    code: "VALIDATION_ERROR",
    error: firstMessage,
    ...(Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
  };
}

/**
 * Converts unknown thrown errors (AuthError, unexpected DB/runtime failures) into ActionResult.
 */
export function handleActionError<T = never>(err: unknown): ActionResult<T> {
  if (isAuthError(err)) {
    return {
      ok: false,
      code: err.code,
      error: err.message,
    };
  }

  console.error("[GymFlow Action Error]", err);
  return {
    ok: false,
    code: "INTERNAL_ERROR",
    error: "An unexpected server error occurred. Please try again.",
  };
}

/**
 * Checks whether an error (or its cause chain) represents a PostgreSQL error code.
 */
export function isPgErrorCode(err: unknown, code: string): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const record = current as { code?: unknown; cause?: unknown };
    if (record.code === code) {
      return true;
    }
    current = record.cause;
  }
  return false;
}
