import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTavilySource } from "./tavily";

const fixture = JSON.parse(
  readFileSync(join(__dirname, "__fixtures__/tavily-sample.json"), "utf-8"),
);

describe("tavily source", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.TAVILY_API_KEY = "test-tavily-key";
    fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(fixture), { status: 200 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("id is 'tavily'", () => {
    const src = createTavilySource();
    expect(src.id).toBe("tavily");
  });

  it("fetch returns mapped SourceItems", async () => {
    const src = createTavilySource();
    const result = await src.fetch({ query: "Ledger problems", maxItems: 10 });

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      title: "Ledger review 2024: still the best hardware wallet?",
      url: "https://example-blog.com/ledger-review",
      sourceId: "tavily",
    });
    expect(result.items[0].domain).toBe("example-blog.com");
    expect(result.costUsd).toBeCloseTo(0.005, 3);
  });

  it("estimateCost returns a fixed small number", () => {
    const src = createTavilySource();
    const cost = src.estimateCost({ query: "x", maxItems: 10 });
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(0.02);
  });
});
