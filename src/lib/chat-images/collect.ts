import { MAX_RESEND_IMAGES } from "./limits";
import type { MessageAttachment } from "./types";

export function collectRecentAttachments(
  messages: Array<{ attachments?: MessageAttachment[] }>,
  limit = MAX_RESEND_IMAGES,
): MessageAttachment[] {
  return messages.flatMap((message) => message.attachments ?? []).slice(-limit);
}
