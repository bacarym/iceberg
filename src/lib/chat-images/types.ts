import type { ChatImageMimeType } from "./limits";

export interface MessageAttachment {
  id: string;
  mimeType: ChatImageMimeType;
  name: string;
}

export interface ModelImage {
  mimeType: ChatImageMimeType;
  data: string;
}

export interface StoredChatImage {
  id: string;
  mimeType: ChatImageMimeType;
  name: string;
  bytes: ArrayBuffer;
}

export interface ChatRetryDraft {
  content: string;
  attachments?: MessageAttachment[];
}
