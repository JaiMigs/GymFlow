import { NextResponse, type NextRequest } from "next/server";

import { isAuthError, requireAdmin } from "@/lib/auth";
import {
  isAllowedPhotoMimeType,
  MAX_PHOTO_UPLOAD_BYTES,
  StorageValidationError,
  uploadMemberPhoto,
  verifyPhotoMagicBytes,
} from "@/lib/storage";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    await requireAdmin();

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Photo file is required." },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "Uploaded photo file is empty." },
        { status: 400 }
      );
    }

    if (file.size > MAX_PHOTO_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Photo exceeds the 150 KB maximum upload size." },
        { status: 400 }
      );
    }

    if (!isAllowedPhotoMimeType(file.type)) {
      return NextResponse.json(
        { error: "Unsupported photo format. Allowed types: WebP, JPEG, PNG." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!verifyPhotoMagicBytes(buffer, file.type)) {
      return NextResponse.json(
        {
          error:
            "Uploaded photo content does not match the declared image format.",
        },
        { status: 400 }
      );
    }

    const result = await uploadMemberPhoto({
      buffer,
      mimeType: file.type,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (isAuthError(err)) {
      return NextResponse.json(
        { error: err.message },
        { status: err.httpStatus }
      );
    }
    if (err instanceof StorageValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[Photo Upload Route Error]", err);
    return NextResponse.json(
      { error: "Failed to process photo upload." },
      { status: 500 }
    );
  }
}
