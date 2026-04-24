import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createApifyProductHuntSource } from "./apify-producthunt";

const fixture = JSON.parse(
  readFileSync(
    join(__dirname, "__fixtures__/apify-producthunt-sample.json"),
    "utf-8",
  ),
);

describe("apify-producthunt source", () => {
  beforeEach(() => {
    process.env.APIFY_API_KEY = "test-key";
  });

  it("id is 'apify-producthunt'", () => {
    const src = createApifyProductHuntSource();
    expect(src.id).toBe("apify-producthunt");
  });

  it("fetch maps PH items to SourceItems with tagline + comments in content", async () => {
    const src = createApifyProductHuntSource({
      actorId: "test/ph",
      client: {
        runActor: vi.fn().mockResolvedValue({
          runId: "r1",
          items: fixture,
          computeUnits: 0.08,
          status: "SUCCEEDED",
        }),
      },
    });

    const result = await src.fetch({ query: "hardware wallet", maxItems: 15 });

    expect(result.items).toHaveLength(2);
    const first = result.items[0];
    expect(first.title).toBe("SafeBox HW");
    expect(first.domain).toBe("producthunt.com");
    expect(first.sourceId).toBe("apify-producthunt");
    expect(first.score).toBe(412);
    expect(first.content).toContain("Tagline: A simpler hardware wallet");
    expect(first.content).toContain("Finally, something my wife might");
    expect(first.meta).toMatchObject({ commentsCount: 87 });
  });

  it("handles items with no top comments", async () => {
    const minimal = [
      {
        url: "https://ph.com/x",
        name: "X",
        tagline: "Just a tagline",
      },
    ];
    const src = createApifyProductHuntSource({
      actorId: "test/ph",
      client: {
        runActor: vi.fn().mockResolvedValue({ runId: "r", items: minimal, computeUnits: 0.05 }),
      },
    });
    const result = await src.fetch({ query: "x", maxItems: 10 });
    expect(result.items[0].content).toContain("Just a tagline");
    expect(result.items[0].content).not.toContain("Top comments");
  });

  it("estimateCost scales with maxItems", () => {
    const src = createApifyProductHuntSource();
    const low = src.estimateCost({ query: "x", maxItems: 5 });
    const high = src.estimateCost({ query: "x", maxItems: 30 });
    expect(high).toBeGreaterThan(low);
  });

  it("filters items missing url or name", async () => {
    const mixed = [
      { url: "https://ph.com/a", name: "A" },
      { url: "https://ph.com/b" },
      { name: "no url" },
    ];
    const src = createApifyProductHuntSource({
      actorId: "test/ph",
      client: {
        runActor: vi.fn().mockResolvedValue({ runId: "r", items: mixed, computeUnits: 0.05 }),
      },
    });
    const result = await src.fetch({ query: "x", maxItems: 10 });
    expect(result.items).toHaveLength(1);
  });
});
