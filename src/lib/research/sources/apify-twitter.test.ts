import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createApifyTwitterSource } from "./apify-twitter";

const fixture = JSON.parse(
  readFileSync(join(__dirname, "__fixtures__/apify-twitter-sample.json"), "utf-8"),
);

describe("apify-twitter source", () => {
  beforeEach(() => {
    process.env.APIFY_API_KEY = "test-key";
  });

  it("id is 'apify-twitter'", () => {
    const src = createApifyTwitterSource();
    expect(src.id).toBe("apify-twitter");
  });

  it("fetch maps tweet items to SourceItems with text-to-title truncation", async () => {
    const src = createApifyTwitterSource({
      actorId: "test/tweet-scraper",
      client: {
        runActor: vi.fn().mockResolvedValue({
          runId: "r1",
          items: fixture,
          computeUnits: 0.06,
          status: "SUCCEEDED",
        }),
      },
    });

    const result = await src.fetch({ query: "Ledger", maxItems: 100 });

    expect(result.items).toHaveLength(3);
    const first = result.items[0];
    expect(first.domain).toBe("x.com");
    expect(first.sourceId).toBe("apify-twitter");
    expect(first.author).toBe("cryptofan");
    expect(first.score).toBe(203);
    // Title = first 120 chars of text; original is shorter so no ellipsis
    expect(first.title).toContain("Just spent 3 hours");
    expect(first.content).toContain("Support hasn't replied");
    expect(first.meta).toMatchObject({ retweets: 18, replies: 42, views: 18450 });
  });

  it("truncates long tweets with ellipsis in the title field", async () => {
    const longTweet = {
      id: "x",
      url: "https://x.com/long/status/x",
      text: "a".repeat(200),
      author: { userName: "long" },
    };
    const src = createApifyTwitterSource({
      actorId: "test/tweet-scraper",
      client: {
        runActor: vi.fn().mockResolvedValue({
          runId: "r1",
          items: [longTweet],
          computeUnits: 0.05,
        }),
      },
    });

    const result = await src.fetch({ query: "x", maxItems: 50 });
    expect(result.items[0].title.endsWith("…")).toBe(true);
    expect(result.items[0].title.length).toBeLessThanOrEqual(121);
  });

  it("estimateCost scales with maxItems", () => {
    const src = createApifyTwitterSource();
    const low = src.estimateCost({ query: "x", maxItems: 20 });
    const high = src.estimateCost({ query: "x", maxItems: 200 });
    expect(high).toBeGreaterThan(low);
  });

  it("filters out items missing url or text", async () => {
    const mixed = [
      { id: "1", url: "https://x.com/a", text: "ok" },
      { id: "2", url: "https://x.com/b" }, // missing text
      { id: "3", text: "no url" }, // missing url
    ];
    const src = createApifyTwitterSource({
      actorId: "test/x",
      client: {
        runActor: vi.fn().mockResolvedValue({ runId: "r", items: mixed, computeUnits: 0.05 }),
      },
    });
    const result = await src.fetch({ query: "x", maxItems: 50 });
    expect(result.items).toHaveLength(1);
  });
});
