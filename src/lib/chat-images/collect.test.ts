import { describe, expect, it } from "vitest";
import { collectRecentAttachments } from "./collect";
import type { MessageAttachment } from "./types";

function attachment(id: string): MessageAttachment {
  return { id, mimeType: "image/png", name: `${id}.png` };
}

describe("collectRecentAttachments", () => {
  it("returns the last 20 attachments across the conversation in order", () => {
    const messages = [
      { attachments: [attachment("a"), attachment("b")] },
      { attachments: undefined },
      { attachments: Array.from({ length: 19 }, (_, index) => attachment(`n${index}`)) },
    ];

    const recent = collectRecentAttachments(messages);

    expect(recent).toHaveLength(20);
    expect(recent[0]?.id).toBe("b");
    expect(recent[19]?.id).toBe("n18");
  });

  it("returns an empty list when no message has attachments", () => {
    expect(collectRecentAttachments([{ attachments: undefined }, {}])).toEqual([]);
  });
});
