import { describe, expect, it } from "vitest";
import { sourceFileError } from "./compress";

describe("sourceFileError", () => {
  it("rejects unsupported types and oversized originals", () => {
    expect(
      sourceFileError(new File(["x"], "anim.gif", { type: "image/gif" })),
    ).toBe("Use PNG, JPG, or WEBP images.");
    expect(
      sourceFileError(
        new File([new Uint8Array(8 * 1024 * 1024 + 1)], "huge.png", {
          type: "image/png",
        }),
      ),
    ).toBe("This image is too large (max 8 MB).");
    expect(
      sourceFileError(new File(["x"], "ok.png", { type: "image/png" })),
    ).toBeNull();
  });
});
