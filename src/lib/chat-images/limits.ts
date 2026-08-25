export const MAX_IMAGES_PER_MESSAGE = 10;
export const MAX_RESEND_IMAGES = 20;
export const MAX_IMAGES_PER_REQUEST = MAX_RESEND_IMAGES;
export const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
export const MAX_COMPRESSED_BYTES = 900 * 1024;
export const MAX_IMAGE_EDGE_PX = 1600;
export const JPEG_QUALITY = 0.85;

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type ChatImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export function isChatImageMimeType(
  value: unknown,
): value is ChatImageMimeType {
  return (
    typeof value === "string" &&
    (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value)
  );
}
