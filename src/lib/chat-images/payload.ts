import { collectRecentAttachments } from "./collect";
import { getChatImages } from "./store";
import type { MessageAttachment, ModelImage } from "./types";

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export async function attachmentsToModelImages(
  attachments: MessageAttachment[],
): Promise<ModelImage[]> {
  const stored = await getChatImages(attachments.map((item) => item.id));
  const byId = new Map(stored.map((item) => [item.id, item]));
  const images: ModelImage[] = [];
  for (const attachment of attachments) {
    const image = byId.get(attachment.id);
    if (!image) continue;
    images.push({
      mimeType: image.mimeType,
      data: arrayBufferToBase64(image.bytes),
    });
  }
  return images;
}

export async function messagesToApiPayload(
  messages: Array<{
    role: string;
    content: string;
    attachments?: MessageAttachment[];
  }>,
): Promise<
  Array<{
    role: "user" | "assistant";
    content: string;
    images?: ModelImage[];
  }>
> {
  const allowedIds = new Set(
    collectRecentAttachments(messages).map((attachment) => attachment.id),
  );
  const payload: Array<{
    role: "user" | "assistant";
    content: string;
    images?: ModelImage[];
  }> = [];
  for (const message of messages) {
    const role: "user" | "assistant" =
      message.role === "assistant" ? "assistant" : "user";
    const kept = (message.attachments ?? []).filter((item) =>
      allowedIds.has(item.id),
    );
    const images = kept.length
      ? await attachmentsToModelImages(kept)
      : undefined;
    payload.push({
      role,
      content: message.content,
      ...(images?.length ? { images } : {}),
    });
  }
  return payload;
}

export async function loadRecentImagesForApi(
  messages: Array<{ attachments?: MessageAttachment[] }>,
): Promise<ModelImage[]> {
  return attachmentsToModelImages(collectRecentAttachments(messages));
}
