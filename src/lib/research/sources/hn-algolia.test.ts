import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHNAlgoliaSource } from "./hn-algolia";

const fixture = JSON.parse(
  readFileSync(join(__dirname, "__fixtures__/hn-algolia-sample.json"), "utf-8"),
);

describe("hn-algolia source", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockImplementation(
      () => new Response(JSON.stringify(fixture), { status: 200 }),
    );
  });

  it("id is 'hn-algolia' and costs 0", () => {
    const src = createHNAlgoliaSource({ fetchImpl: fetchMock as unknown as typeof fetch });
    expect(src.id).toBe("hn-algolia");
    expect(src.estimateCost({ query: "x", maxItems: 20 })).toBe(0);
  });

  it("fetch returns mapped SourceItems with HN-specific fields", async () => {
    const src = createHNAlgoliaSource({ fetchImpl: fetchMock as unknown as typeof fetch });
    const result = await src.fetch({ query: "hardware wallet", maxItems: 20 });

    expect(result.items).toHaveLength(3);
    expect(result.items[0]).toMatchObject({
      title: expect.stringContaining("found real user problems"),
      author: "ycstartupfounder",
      score: 142,
      domain: "news.ycombinator.com",
      sourceId: "hn-algolia",
    });
    expect(result.costUsd).toBe(0);
  });

  it("falls back to the HN permalink when url is null (Ask HN case)", async () => {
    const src = createHNAlgoliaSource({ fetchImpl: fetchMock as unknown as typeof fetch });
    const result = await src.fetch({ query: "x", maxItems: 20 });
    const askHn = result.items.find((i) => i.title.startsWith("Ask HN"));
    expect(askHn?.url).toBe("https://news.ycombinator.com/item?id=38712100");
  });

  it("uses story_text as content when present, else title", async () => {
    const src = createHNAlgoliaSource({ fetchImpl: fetchMock as unknown as typeof fetch });
    const result = await src.fetch({ query: "x", maxItems: 20 });
    const askHn = result.items.find((i) => i.title.startsWith("Ask HN"));
    expect(askHn?.content).toContain("papercuts");
    const showHn = result.items.find((i) => i.title.startsWith("Show HN"));
    expect(showHn?.content).toContain("found real user problems");
  });

  it("respects maxItems as upper bound", async () => {
    const src = createHNAlgoliaSource({ fetchImpl: fetchMock as unknown as typeof fetch });
    const result = await src.fetch({ query: "x", maxItems: 2 });
    expect(result.items).toHaveLength(2);
  });

  it("adds a warning when API returns zero hits", async () => {
    const emptyFetch = vi.fn().mockImplementation(
      () => new Response(JSON.stringify({ hits: [] }), { status: 200 }),
    );
    const src = createHNAlgoliaSource({ fetchImpl: emptyFetch as unknown as typeof fetch });
    const result = await src.fetch({ query: "nothing", maxItems: 20 });
    expect(result.items).toHaveLength(0);
    expect(result.warnings[0]).toMatch(/zero usable/);
  });

  it("throws when the API returns a non-2xx status", async () => {
    const failFetch = vi.fn().mockImplementation(
      () => new Response("server error", { status: 500 }),
    );
    const src = createHNAlgoliaSource({ fetchImpl: failFetch as unknown as typeof fetch });
    await expect(src.fetch({ query: "x", maxItems: 20 })).rejects.toThrow(/hn-algolia fetch failed/);
  });
});
