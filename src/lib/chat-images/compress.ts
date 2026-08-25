import {
  JPEG_QUALITY,
  MAX_COMPRESSED_BYTES,
  MAX_IMAGE_EDGE_PX,
  MAX_SOURCE_BYTES,
  isChatImageMimeType,
  type ChatImageMimeType,
} from "./limits";

export interface CompressedChatImage {
  bytes: ArrayBuffer;
  mimeType: ChatImageMimeType;
  name: string;
}

export function sourceFileError(file: File): string | null {
  const mime = file.type === "image/jpg" ? "image/jpeg" : file.type;
  if (!isChatImageMimeType(mime)) {
    return "Use PNG, JPG, or WEBP images.";
  }
  if (file.size > MAX_SOURCE_BYTES) {
    return "This image is too large (max 8 MB).";
  }
  return null;
}

function drawToCanvas(
  source: ImageBitmap | HTMLImageElement,
): HTMLCanvasElement {
  const width = "width" in source ? source.width : 0;
  const height = "height" in source ? source.height : 0;
  const scale = Math.min(1, MAX_IMAGE_EDGE_PX / Math.max(width, height, 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Couldn't process that image. Try another screenshot.");
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new Error("Couldn't process that image. Try another screenshot."),
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(file);
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new Error("Couldn't process that image. Try another screenshot."));
      image.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function compressChatImage(
  file: File,
): Promise<CompressedChatImage> {
  const validationError = sourceFileError(file);
  if (validationError) {
    throw new Error(validationError);
  }
  const sourceMime =
    file.type === "image/jpg" ? "image/jpeg" : file.type;
  if (!isChatImageMimeType(sourceMime)) {
    throw new Error("Use PNG, JPG, or WEBP images.");
  }

  const bitmap = await loadBitmap(file);
  try {
    const canvas = drawToCanvas(bitmap);
    let mimeType: ChatImageMimeType =
      sourceMime === "image/png" ? "image/png" : sourceMime;
    let blob = await canvasToBlob(
      canvas,
      mimeType,
      mimeType === "image/png" ? 1 : JPEG_QUALITY,
    );
    if (blob.size > MAX_COMPRESSED_BYTES) {
      mimeType = "image/jpeg";
      blob = await canvasToBlob(canvas, mimeType, 0.8);
    }
    if (blob.size > MAX_COMPRESSED_BYTES) {
      blob = await canvasToBlob(canvas, "image/jpeg", 0.7);
      mimeType = "image/jpeg";
    }
    if (blob.size > MAX_COMPRESSED_BYTES) {
      throw new Error("This image is too large (max 8 MB).");
    }
    return {
      bytes: await blob.arrayBuffer(),
      mimeType,
      name: file.name || "screenshot",
    };
  } finally {
    if ("close" in bitmap && typeof bitmap.close === "function") {
      bitmap.close();
    }
  }
}
