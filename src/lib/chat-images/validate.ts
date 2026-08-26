import {
  MAX_COMPRESSED_BYTES,
  MAX_IMAGES_PER_MESSAGE,
  MAX_IMAGES_PER_REQUEST,
  isChatImageMimeType,
} from "./limits";
import type { ModelImage } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stripDataUrlPrefix(data: string): string {
  const match = data.match(/^data:[^;]+;base64,(.+)$/);
  return match?.[1] ?? data;
}

function isBase64(value: string): boolean {
  return /^[A-Za-z0-9+/]+={0,2}$/.test(value) && value.length >= 8;
}

function decodedByteLength(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

export function parseRequestImages(
  value: unknown,
  max = MAX_IMAGES_PER_REQUEST,
): { ok: true; images: ModelImage[] } | { ok: false; error: string } {
  if (value === undefined) {
    return { ok: true, images: [] };
  }
  if (!Array.isArray(value)) {
    return { ok: false, error: "images must be an array." };
  }
  if (value.length > max) {
    return {
      ok: false,
      error:
        max === MAX_IMAGES_PER_MESSAGE
          ? "You can attach up to 10 images per message."
          : "You can send at most 20 images.",
    };
  }

  const images: ModelImage[] = [];
  for (const item of value) {
    if (!isRecord(item)) {
      return { ok: false, error: "Each image must be an object." };
    }
    if (!isChatImageMimeType(item.mimeType)) {
      return { ok: false, error: "Use PNG, JPG, or WEBP images." };
    }
    if (typeof item.data !== "string" || !item.data.trim()) {
      return { ok: false, error: "Each image must include base64 data." };
    }
    const data = stripDataUrlPrefix(item.data.trim());
    if (!isBase64(data)) {
      return { ok: false, error: "Each image must include base64 data." };
    }
    if (decodedByteLength(data) > MAX_COMPRESSED_BYTES) {
      return { ok: false, error: "An image is too large after compression." };
    }
    images.push({ mimeType: item.mimeType, data });
  }
  return { ok: true, images };
}

export function parseConversationMessages(
  value: unknown,
):
  | { ok: true; messages: Array<{ role: "user" | "assistant"; content: string; images?: ModelImage[] }> }
  | { ok: false; error: string } {
  if (!Array.isArray(value)) {
    return { ok: false, error: "messages must be an array." };
  }

  const messages: Array<{
    role: "user" | "assistant";
    content: string;
    images?: ModelImage[];
  }> = [];
  let totalImages = 0;

  for (const item of value) {
    if (!isRecord(item)) {
      return { ok: false, error: "Each message must be an object." };
    }
    if (item.role !== "user" && item.role !== "assistant") {
      return { ok: false, error: "Each message must have a user or assistant role." };
    }
    if (typeof item.content !== "string") {
      return { ok: false, error: "Each message must include text content." };
    }
    const parsedImages = parseRequestImages(
      item.images,
      MAX_IMAGES_PER_MESSAGE,
    );
    if (!parsedImages.ok) {
      return parsedImages;
    }
    totalImages += parsedImages.images.length;
    if (totalImages > MAX_IMAGES_PER_REQUEST) {
      return { ok: false, error: "You can send at most 20 images." };
    }
    messages.push({
      role: item.role,
      content: item.content,
      ...(parsedImages.images.length ? { images: parsedImages.images } : {}),
    });
  }

  return { ok: true, messages };
}

export function screenshotContextNote(imageCount: number): string {
  if (imageCount <= 0) return "";
  return `\n\nThe user attached ${imageCount} screenshot(s). Use visible UI, copy, layout, and product details as additional context. Do not invent details that are not visible.`;
}
