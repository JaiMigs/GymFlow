import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { PhotoStorageMode, PhotoUploadResponse } from "@/types/contracts";

export const MEMBER_PHOTOS_BUCKET = "member-photos";
export const MAX_PHOTO_UPLOAD_BYTES = 153_600; // 150 KB
export const FALLBACK_DATA_URL_MAX_BYTES = 102_400; // 100 KB

export const ALLOWED_PHOTO_MIME_TYPES = [
  "image/webp",
  "image/jpeg",
  "image/png",
] as const;

export type AllowedPhotoMimeType = (typeof ALLOWED_PHOTO_MIME_TYPES)[number];

const MIME_TO_EXT: Record<AllowedPhotoMimeType, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export class StorageValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageValidationError";
  }
}

export function isAllowedPhotoMimeType(
  mimeType: string
): mimeType is AllowedPhotoMimeType {
  return (ALLOWED_PHOTO_MIME_TYPES as readonly string[]).includes(mimeType);
}

/**
 * Verifies the leading file magic bytes match the declared image MIME type:
 * - WebP: `RIFF....WEBP`
 * - JPEG: `FF D8 FF`
 * - PNG: `89 50 4E 47`
 */
export function verifyPhotoMagicBytes(
  buffer: Buffer,
  mimeType: AllowedPhotoMimeType
): boolean {
  switch (mimeType) {
    case "image/webp":
      return (
        buffer.byteLength >= 12 &&
        buffer[0] === 0x52 &&
        buffer[1] === 0x49 &&
        buffer[2] === 0x46 &&
        buffer[3] === 0x46 &&
        buffer[8] === 0x57 &&
        buffer[9] === 0x45 &&
        buffer[10] === 0x42 &&
        buffer[11] === 0x50
      );
    case "image/jpeg":
      return (
        buffer.byteLength >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );
    case "image/png":
      return (
        buffer.byteLength >= 4 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
  }
}

function getSupabaseAdminClient(): SupabaseClient | null {
  const url =
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function isBucketNotFoundError(err: {
  message?: string;
  statusCode?: string | number;
  status?: number;
}): boolean {
  const code = String(err.statusCode ?? err.status ?? "");
  if (code === "404") {
    return true;
  }
  return /bucket not found/i.test(err.message ?? "");
}

function buildFallbackResult(
  buffer: Buffer,
  mimeType: AllowedPhotoMimeType
): PhotoUploadResponse {
  if (buffer.byteLength <= FALLBACK_DATA_URL_MAX_BYTES) {
    const dataUrl = `data:${mimeType};base64,${buffer.toString("base64")}`;
    return {
      ok: true,
      photoUrl: dataUrl,
      storageMode: "FALLBACK_DATA_URL" satisfies PhotoStorageMode,
      warning:
        "Supabase Storage bucket unavailable; using inline compressed image fallback.",
    };
  }

  return {
    ok: true,
    photoUrl: null,
    storageMode: "UNAVAILABLE" satisfies PhotoStorageMode,
    warning:
      "Photo storage unavailable; member saved with initials avatar fallback.",
  };
}

/**
 * Uploads a member photo to Supabase Storage (`member-photos` bucket),
 * auto-creating the public bucket if missing, and degrading gracefully to
 * a compact data URL (<= 100 KB) or initials fallback when unavailable.
 */
export async function uploadMemberPhoto(input: {
  buffer: Buffer;
  mimeType: string;
}): Promise<PhotoUploadResponse> {
  const { buffer, mimeType } = input;

  if (!isAllowedPhotoMimeType(mimeType)) {
    throw new StorageValidationError(
      "Unsupported photo format. Allowed types: WebP, JPEG, PNG."
    );
  }

  if (buffer.byteLength === 0) {
    throw new StorageValidationError("Uploaded photo file is empty.");
  }

  if (buffer.byteLength > MAX_PHOTO_UPLOAD_BYTES) {
    throw new StorageValidationError(
      "Photo exceeds the 150 KB maximum upload size."
    );
  }

  if (!verifyPhotoMagicBytes(buffer, mimeType)) {
    throw new StorageValidationError(
      "Uploaded photo content does not match the declared image format."
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return buildFallbackResult(buffer, mimeType);
  }

  const ext = MIME_TO_EXT[mimeType];
  const objectPath = `members/${randomUUID()}.${ext}`;

  try {
    let { error: uploadError } = await supabase.storage
      .from(MEMBER_PHOTOS_BUCKET)
      .upload(objectPath, buffer, {
        contentType: mimeType,
        upsert: false,
        cacheControl: "31536000",
      });

    if (uploadError && isBucketNotFoundError(uploadError)) {
      const { error: createError } = await supabase.storage.createBucket(
        MEMBER_PHOTOS_BUCKET,
        {
          public: true,
          fileSizeLimit: MAX_PHOTO_UPLOAD_BYTES,
          allowedMimeTypes: [...ALLOWED_PHOTO_MIME_TYPES],
        }
      );

      if (!createError || /already exists/i.test(createError.message)) {
        const retry = await supabase.storage
          .from(MEMBER_PHOTOS_BUCKET)
          .upload(objectPath, buffer, {
            contentType: mimeType,
            upsert: false,
            cacheControl: "31536000",
          });
        uploadError = retry.error;
      }
    }

    if (uploadError) {
      return buildFallbackResult(buffer, mimeType);
    }

    const { data } = supabase.storage
      .from(MEMBER_PHOTOS_BUCKET)
      .getPublicUrl(objectPath);

    return {
      ok: true,
      photoUrl: data.publicUrl,
      storageMode: "SUPABASE_STORAGE" satisfies PhotoStorageMode,
    };
  } catch {
    return buildFallbackResult(buffer, mimeType);
  }
}

/**
 * Best-effort deletion of a Supabase Storage member photo.
 * Safe no-op for null, inline data URLs, or unconfigured Storage.
 */
export async function deleteMemberPhoto(
  photoUrl: string | null | undefined
): Promise<void> {
  if (!photoUrl || photoUrl.startsWith("data:")) {
    return;
  }

  const marker = `/storage/v1/object/public/${MEMBER_PHOTOS_BUCKET}/`;
  const markerIndex = photoUrl.indexOf(marker);
  if (markerIndex === -1) {
    return;
  }

  const objectPath = photoUrl.slice(markerIndex + marker.length).split("?")[0];
  if (!objectPath) {
    return;
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return;
  }

  try {
    await supabase.storage.from(MEMBER_PHOTOS_BUCKET).remove([objectPath]);
  } catch {
    // Non-critical cleanup; avoid failing member mutations on storage errors
  }
}
