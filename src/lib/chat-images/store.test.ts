import { afterEach, describe, expect, it } from "vitest";
import {
  getChatImage,
  getChatImages,
  putChatImage,
  resetChatImageStoreForTests,
} from "./store";

afterEach(() => {
  resetChatImageStoreForTests();
});

describe("chat image store", () => {
  it("round-trips image bytes by id without requiring IndexedDB", async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    await putChatImage({
      id: "img-1",
      mimeType: "image/png",
      name: "screen.png",
      bytes,
    });

    const stored = await getChatImage("img-1");
    expect(stored?.name).toBe("screen.png");
    expect(stored?.mimeType).toBe("image/png");
    expect(new Uint8Array(stored?.bytes ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  it("returns only the requested ids in the given order", async () => {
    await putChatImage({
      id: "a",
      mimeType: "image/jpeg",
      name: "a.jpg",
      bytes: new Uint8Array([9]).buffer,
    });
    await putChatImage({
      id: "b",
      mimeType: "image/webp",
      name: "b.webp",
      bytes: new Uint8Array([8]).buffer,
    });

    const images = await getChatImages(["b", "missing", "a"]);
    expect(images.map((image) => image.id)).toEqual(["b", "a"]);
  });
});
