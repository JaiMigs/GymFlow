"use client";

export interface CompressedImageResult {
  file: File;
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
}

const MAX_DIMENSION = 400;
const TARGET_MAX_BYTES = 100 * 1024; // 100 KB

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unable to decode the selected image file."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to read compressed image."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read compressed image."));
    reader.readAsDataURL(blob);
  });
}

/**
 * Formats byte count into a human-readable KB string (e.g. "64 KB").
 */
export function formatImageSizeKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Compresses an image file in the browser using HTMLCanvasElement into a
 * max 400x400px WebP image targeting <= 100 KB.
 */
export async function compressMemberPhoto(
  inputFile: File,
  options?: { maxDimension?: number; maxBytes?: number }
): Promise<CompressedImageResult> {
  if (!inputFile.type.startsWith("image/")) {
    throw new Error("Please select a valid image file (JPEG, PNG, or WebP).");
  }

  const maxDim = options?.maxDimension ?? MAX_DIMENSION;
  const maxBytes = options?.maxBytes ?? TARGET_MAX_BYTES;

  const img = await loadImageFromFile(inputFile);
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  let width = Math.max(1, Math.round(img.width * scale));
  let height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser canvas is unavailable for image compression.");
  }

  let bestBlob: Blob | null = null;
  let currentWidth = width;
  let currentHeight = height;

  // Try progressive WebP quality steps, then reduce dimensions if still above target
  for (let dimStep = 0; dimStep < 3; dimStep++) {
    canvas.width = currentWidth;
    canvas.height = currentHeight;
    ctx.clearRect(0, 0, currentWidth, currentHeight);
    ctx.drawImage(img, 0, 0, currentWidth, currentHeight);

    for (const quality of [0.85, 0.72, 0.6, 0.48, 0.36]) {
      const blob = await canvasToBlob(canvas, "image/webp", quality);
      if (!blob) continue;
      bestBlob = blob;
      if (blob.size <= maxBytes) {
        width = currentWidth;
        height = currentHeight;
        const dataUrl = await blobToDataUrl(blob);
        const baseName = inputFile.name.replace(/\.[^.]+$/, "") || "member-photo";
        const compressedFile = new File([blob], `${baseName}.webp`, {
          type: "image/webp",
        });
        return {
          file: compressedFile,
          dataUrl,
          sizeBytes: blob.size,
          width,
          height,
        };
      }
    }

    currentWidth = Math.max(120, Math.round(currentWidth * 0.8));
    currentHeight = Math.max(120, Math.round(currentHeight * 0.8));
  }

  if (!bestBlob) {
    throw new Error("Could not compress image into WebP format.");
  }

  const dataUrl = await blobToDataUrl(bestBlob);
  const baseName = inputFile.name.replace(/\.[^.]+$/, "") || "member-photo";
  const compressedFile = new File([bestBlob], `${baseName}.webp`, {
    type: bestBlob.type || "image/webp",
  });

  return {
    file: compressedFile,
    dataUrl,
    sizeBytes: bestBlob.size,
    width: canvas.width,
    height: canvas.height,
  };
}
