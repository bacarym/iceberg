import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createApifyYouTubeSource } from "./apify-youtube";

const fixture = JSON.parse(
  readFileSync(join(__dirname, "__fixtures__/apify-youtube-sample.json"), "utf-8"),
);

describe("apify-youtube source", () => {
  beforeEach(() => {
    process.env.APIFY_API_KEY = "test-key";
  });

  it("id is 'apify-youtube'", () => {
    const src = createApifyYouTubeSource();
    expect(src.id).toBe("apify-youtube");
  });

  it("fetch merges description + transcript excerpt + top comments into content", async () => {
    const src = createApifyYouTubeSource({
      actorId: "test/yt",
      client: {
        runActor: vi.fn().mockResolvedValue({
          runId: "r1",
          items: fixture,
          computeUnits: 0.15,
          status: "SUCCEEDED",
        }),
      },
    });

    const result = await src.fetch({ query: "Ledger review", maxItems: 10 });

    expect(result.items).toHaveLength(2);
    const first = result.items[0];
    expect(first.sourceId).toBe("apify-youtube");
    expect(first.domain).toBe("youtube.com");
    expect(first.author).toBe("Crypto Reviews HQ");
    expect(first.score).toBe(125400);
    expect(first.content).toContain("nightmare");
    expect(first.content).toContain("Transcript excerpt");
    expect(first.content).toContain("Moved to Trezor");
    expect(first.meta).toMatchObject({
      videoId: "abcdef12345",
      likes: 3210,
      commentsCount: 412,
    });
  });

  it("handles videos with no top comments gracefully", async () => {
    const noComments = [
      {
        url: "https://www.youtube.com/watch?v=zz",
        title: "Test",
        id: "zz",
        description: "Just description",
      },
    ];
    const src = createApifyYouTubeSource({
      actorId: "test/yt",
      client: {
        runActor: vi.fn().mockResolvedValue({ runId: "r", items: noComments, computeUnits: 0.1 }),
      },
    });
    const result = await src.fetch({ query: "x", maxItems: 10 });
    expect(result.items[0].content).toContain("Just description");
    expect(result.items[0].content).not.toContain("Top comments");
  });

  it("estimateCost scales with maxItems", () => {
    const src = createApifyYouTubeSource();
    const low = src.estimateCost({ query: "x", maxItems: 5 });
    const high = src.estimateCost({ query: "x", maxItems: 30 });
    expect(high).toBeGreaterThan(low);
  });

  it("filters out items missing url or title", async () => {
    const mixed = [
      { url: "https://yt.com/a", title: "A" },
      { url: "https://yt.com/b" },
      { title: "no url" },
    ];
    const src = createApifyYouTubeSource({
      actorId: "test/yt",
      client: {
        runActor: vi.fn().mockResolvedValue({ runId: "r", items: mixed, computeUnits: 0.1 }),
      },
    });
    const result = await src.fetch({ query: "x", maxItems: 10 });
    expect(result.items).toHaveLength(1);
  });
});
