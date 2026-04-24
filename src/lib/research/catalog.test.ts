import { describe, it, expect } from "vitest";
import { AGENT_CATALOG, getAgentById, findAgentsBySource } from "./catalog";

describe("agent catalog", () => {
  it("exports at least 2 agents for M1 (Reddit + generic-web)", () => {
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

  it("getAgentById returns the agent or undefined", () => {
    expect(getAgentById("reddit-complaints")?.sourceId).toBe("apify-reddit");
    expect(getAgentById("nonexistent")).toBeUndefined();
  });

  it("findAgentsBySource returns matching agents", () => {
    const redditAgents = findAgentsBySource("apify-reddit");
    expect(redditAgents.length).toBeGreaterThan(0);
    expect(redditAgents.every((a) => a.sourceId === "apify-reddit")).toBe(true);
  });
});
