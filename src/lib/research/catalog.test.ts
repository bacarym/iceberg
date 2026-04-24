import { describe, it, expect } from "vitest";
import {
  AGENT_CATALOG,
  getAgentById,
  findAgentsBySource,
  findAgentsByCategory,
} from "./catalog";

describe("agent catalog", () => {
  it("exports the full M2 catalog of 8 agents covering all 6 source types", () => {
    expect(AGENT_CATALOG).toHaveLength(8);
    const sourceIds = new Set(AGENT_CATALOG.map((a) => a.sourceId));
    expect(sourceIds).toEqual(
      new Set([
        "apify-reddit",
        "apify-twitter",
        "apify-youtube",
        "apify-producthunt",
        "hn-algolia",
        "tavily",
      ]),
    );
  });

  it("includes the M1 seed agents (reddit-complaints + generic-web)", () => {
    const ids = AGENT_CATALOG.map((a) => a.id);
    expect(ids).toContain("reddit-complaints");
    expect(ids).toContain("generic-web");
  });

  it("all agents have unique ids", () => {
    const ids = AGENT_CATALOG.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("all agents have valid source references", () => {
    const validSources = new Set([
      "apify-reddit",
      "apify-twitter",
      "apify-youtube",
      "apify-producthunt",
      "hn-algolia",
      "tavily",
    ]);
    for (const agent of AGENT_CATALOG) {
      expect(validSources.has(agent.sourceId)).toBe(true);
    }
  });

  it("every agent's queryTemplate contains the {topic} placeholder", () => {
    for (const agent of AGENT_CATALOG) {
      expect(agent.queryTemplate).toContain("{topic}");
    }
  });

  it("every agent has a positive intensityWeight and minResults threshold", () => {
    for (const agent of AGENT_CATALOG) {
      expect(agent.intensityWeight).toBeGreaterThan(0);
      expect(agent.intensityWeight).toBeLessThanOrEqual(1);
      expect(agent.minResultsToBeUseful).toBeGreaterThan(0);
    }
  });

  it("getAgentById returns the agent or undefined", () => {
    expect(getAgentById("reddit-complaints")?.sourceId).toBe("apify-reddit");
    expect(getAgentById("nonexistent")).toBeUndefined();
  });

  it("findAgentsBySource returns matching agents", () => {
    const redditAgents = findAgentsBySource("apify-reddit");
    expect(redditAgents.length).toBe(2); // complaints + discussions
    expect(redditAgents.every((a) => a.sourceId === "apify-reddit")).toBe(true);
  });

  it("findAgentsByCategory groups agents by theme", () => {
    const complaints = findAgentsByCategory("complaints");
    const discussions = findAgentsByCategory("discussions");
    const reviews = findAgentsByCategory("reviews");
    const comparisons = findAgentsByCategory("comparisons");

    expect(complaints.length).toBeGreaterThanOrEqual(2);
    expect(discussions.length).toBeGreaterThanOrEqual(2);
    expect(reviews.length).toBeGreaterThanOrEqual(1);
    expect(comparisons.length).toBeGreaterThanOrEqual(1);
  });
});
