import { describe, expect, it } from "vitest";
import {
  parseConversationMessages,
  parseRequestImages,
} from "./validate";

const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("parseRequestImages", () => {
  it("accepts an omitted images field as an empty list", () => {
    expect(parseRequestImages(undefined)).toEqual({ ok: true, images: [] });
  });

  it("accepts allowlisted base64 images and strips a data URL prefix", () => {
    const parsed = parseRequestImages([
      { mimeType: "image/png", data: `data:image/png;base64,${PNG_BASE64}` },
    ]);

    expect(parsed).toEqual({
      ok: true,
      images: [{ mimeType: "image/png", data: PNG_BASE64 }],
    });
  });

  it("rejects a gif and more than 20 images", () => {
    expect(
      parseRequestImages([{ mimeType: "image/gif", data: PNG_BASE64 }]),
    ).toEqual({
      ok: false,
      error: "Use PNG, JPG, or WEBP images.",
    });

    const tooMany = Array.from({ length: 21 }, () => ({
      mimeType: "image/png" as const,
      data: PNG_BASE64,
    }));
    expect(parseRequestImages(tooMany)).toEqual({
      ok: false,
      error: "You can send at most 20 images.",
    });
  });
});

describe("parseConversationMessages", () => {
  it("keeps images on the original user message and allows image-only turns", () => {
    const parsed = parseConversationMessages([
      { role: "assistant", content: "Send a screenshot." },
      {
        role: "user",
        content: "",
        images: [{ mimeType: "image/jpeg", data: PNG_BASE64 }],
      },
    ]);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.messages[1]).toEqual({
      role: "user",
      content: "",
      images: [{ mimeType: "image/jpeg", data: PNG_BASE64 }],
    });
  });

  it("rejects more than 10 images on one message", () => {
    const parsed = parseConversationMessages([
      {
        role: "user",
        content: "Look",
        images: Array.from({ length: 11 }, () => ({
          mimeType: "image/png",
          data: PNG_BASE64,
        })),
      },
    ]);

    expect(parsed).toEqual({
      ok: false,
      error: "You can attach up to 10 images per message.",
    });
  });
});
