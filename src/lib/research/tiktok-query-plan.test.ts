import { describe, expect, it } from "vitest";
import {
  TIKTOK_INTENT_LANES,
  createCatalogTikTokQueryPlan,
  createTikTokQueryPlan,
  updateTikTokQueryText,
} from "./tiktok-query-plan";

const localizedQueries = TIKTOK_INTENT_LANES.map((lane) => ({
  lane,
  text: `recherche ${lane}`,
  language: "fr",
}));

describe("TikTok query plan", () => {
  it("creates exactly five stable intent lanes with both collection passes", () => {
    const plan = createTikTokQueryPlan(localizedQueries, "llm");

    expect(plan.queries.map((query) => query.lane)).toEqual(TIKTOK_INTENT_LANES);
    expect(plan.queries.map((query) => query.id)).toEqual([
      "tiktok-pain",
      "tiktok-desire",
      "tiktok-workaround",
      "tiktok-purchase-intent",
      "tiktok-contradiction",
    ]);
    expect(plan.queries[0]).toMatchObject({
      recent: { sort: "LATEST", window: "PAST_MONTH" },
      durable: { sort: "MOST_LIKED", window: "LAST_6_MONTHS" },
      provenance: "llm",
    });
  });

  it("rejects missing, duplicate, or blank lanes", () => {
    expect(() => createTikTokQueryPlan(localizedQueries.slice(0, 4), "llm")).toThrow(
      "exactly five",
    );
    expect(() =>
      createTikTokQueryPlan(
        localizedQueries.map((query, index) =>
          index === 4 ? { ...query, lane: "pain" as const } : query,
        ),
        "llm",
      ),
    ).toThrow("unique intent lane");
    expect(() =>
      createTikTokQueryPlan(
        localizedQueries.map((query, index) =>
          index === 0 ? { ...query, text: "   " } : query,
        ),
        "llm",
      ),
    ).toThrow("non-empty");
  });

  it("edits only query text and preserves provenance and collection metadata", () => {
    const plan = createTikTokQueryPlan(localizedQueries, "llm");
    const next = updateTikTokQueryText(plan, "tiktok-pain", "nouvelle douleur");

    expect(next.queries[0]).toEqual({
      ...plan.queries[0],
      text: "nouvelle douleur",
    });
    expect(plan.queries[0].text).toBe("recherche pain");
  });

  it("creates a complete catalog fallback plan for manually added agents", () => {
    const plan = createCatalogTikTokQueryPlan("budgeting apps");

    expect(plan.queries).toHaveLength(5);
    expect(plan.queries.every((query) => query.text.includes("budgeting apps"))).toBe(
      true,
    );
    expect(plan.queries.every((query) => query.provenance === "catalog")).toBe(true);
  });
});
