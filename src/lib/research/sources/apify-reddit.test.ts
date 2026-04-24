import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createApifyRedditSource } from "./apify-reddit";

const fixture = JSON.parse(
  readFileSync(
    join(__dirname, "__fixtures__/apify-reddit-sample.json"),
    "utf-8",
  ),
);

describe("apify-reddit source", () => {
  beforeEach(() => {
    process.env.APIFY_API_KEY = "test-key";
  });

  it("id is 'apify-reddit'", () => {
    const src = createApifyRedditSource();
    expect(src.id).toBe("apify-reddit");
  });

  it("fetch returns SourceItems mapped from Apify output", async () => {
    const src = createApifyRedditSource({
      actorId: "test/actor",
      client: {
        runActor: vi.fn().mockResolvedValue({
          runId: "r1",
          items: fixture,
          computeUnits: 0.03,
          status: "SUCCEEDED",
        }),
      },
    });

    const result = await src.fetch({ query: "Ledger problems", maxItems: 20 });

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      title: "My Ledger stopped working after firmware update",
      url: "https://reddit.com/r/ledgerwallet/comments/abc123",
      author: "user1",
      score: 42,
      domain: "reddit.com",
      sourceId: "apify-reddit",
    });
    expect(result.items[0].content).toContain("bricked");
    expect(result.items[0].content).toContain("Same happened to me");
    expect(result.costUsd).toBeGreaterThan(0);
  });

  it("estimateCost scales with maxItems", () => {
    const src = createApifyRedditSource();
    const low = src.estimateCost({ query: "x", maxItems: 5 });
    const high = src.estimateCost({ query: "x", maxItems: 50 });
    expect(high).toBeGreaterThan(low);
  });
});
