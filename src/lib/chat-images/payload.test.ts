import { afterEach, describe, expect, it } from "vitest";
import {
  attachmentsToModelImages,
  loadRecentImagesForApi,
  messagesToApiPayload,
} from "./payload";
import { putChatImage, resetChatImageStoreForTests } from "./store";
import type { MessageAttachment } from "./types";

afterEach(() => {
  resetChatImageStoreForTests();
});

function attachment(id: string): MessageAttachment {
  return { id, mimeType: "image/png", name: `${id}.png` };
}

describe("chat image API payload", () => {
  it("resolves stored bytes to raw base64 and keeps images on their message", async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    await putChatImage({
      id: "shot-1",
      mimeType: "image/png",
      name: "shot.png",
      bytes,
    });

    const images = await attachmentsToModelImages([attachment("shot-1")]);
    expect(images).toEqual([
      { mimeType: "image/png", data: btoa(String.fromCharCode(1, 2, 3)) },
    ]);

    const payload = await messagesToApiPayload([
      { role: "assistant", content: "Send a screenshot." },
      {
        role: "user",
        content: "What do you think?",
        attachments: [attachment("shot-1")],
      },
    ]);
    expect(payload[1]?.images).toEqual(images);
    expect(payload[0]?.images).toBeUndefined();
  });

  it("only resends the last 20 attachments for later turns and auto-actions", async () => {
    const attachments = await Promise.all(
      Array.from({ length: 21 }, async (_, index) => {
        const id = `img-${index}`;
        await putChatImage({
          id,
          mimeType: "image/png",
          name: `${id}.png`,
          bytes: new Uint8Array([index]).buffer,
        });
        return attachment(id);
      }),
    );

    const recent = await loadRecentImagesForApi([{ attachments }]);
    expect(recent).toHaveLength(20);
    expect(recent[0]?.data).toBe(btoa(String.fromCharCode(1)));
    expect(recent[19]?.data).toBe(btoa(String.fromCharCode(20)));
  });
});
