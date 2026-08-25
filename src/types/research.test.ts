import { describe, it, expect } from "vitest";
import type {
  SourceId,
  AgentCategory,
  AgentRunStatus,
  AgentDefinition,
  PlannedAgent,
  AgentRunResult,
  ResearchRun,
  SourceItem,
} from "./index";

describe("research v2 types", () => {
  it("SourceId enum includes Apify Reddit and TikTok", () => {
    const ids: SourceId[] = ["apify-reddit", "apify-tiktok"];
    expect(ids).toEqual(["apify-reddit", "apify-tiktok"]);
  });

  it("AgentCategory has 4 literal values", () => {
    const categories: AgentCategory[] = [
      "complaints",
      "reviews",
      "discussions",
      "comparisons",
    ];
    expect(categories).toHaveLength(4);
  });

  it("AgentRunStatus has 5 literal values", () => {
    const statuses: AgentRunStatus[] = [
      "pending",
      "running",
      "done",
      "error",
      "skipped",
    ];
    expect(statuses).toHaveLength(5);
  });

  it("ResearchRun can be constructed as draft", () => {
    const run: ResearchRun = {
      id: "run_1",
      projectId: "proj_1",
      topic: "Ledger",
      mode: "quick",
      status: "draft",
      agents: [],
      estimatedCostUsd: 0,
      createdAt: new Date().toISOString(),
    };
    expect(run.status).toBe("draft");
  });

  it("PlannedAgent fields are typed", () => {
    const agent: PlannedAgent = {
      id: "a_1",
      agentDefId: "reddit-complaints",
      name: "Reddit Complaints Hunter",
      emoji: "😤",
      sourceId: "apify-reddit",
      query: "Ledger problems",
      focus: "purchase pain points",
      status: "pending",
      addedAt: new Date().toISOString(),
    };
    expect(agent.sourceId).toBe("apify-reddit");
  });

  it("AgentRunResult can carry analysis and fallbackUsed", () => {
    const result: AgentRunResult = {
      itemsCount: 5,
      durationMs: 1200,
      costEstimateUsd: 0.05,
      items: [],
      analysis: {
        keyProblems: ["slow"],
        userQuotes: [{ text: "hi", url: "u" }],
        patterns: [],
        intensity: 6,
        summary: "ok",
      },
      fallbackUsed: "tavily",
    };
    expect(result.fallbackUsed).toBe("tavily");
    expect(result.analysis?.intensity).toBe(6);
  });

  it("SourceItem requires sourceId and domain", () => {
    const item: SourceItem = {
      title: "t",
      url: "u",
      content: "c",
      domain: "reddit.com",
      sourceId: "apify-reddit",
    };
    expect(item.domain).toBe("reddit.com");
  });

  it("AgentDefinition fields are typed", () => {
    const def: AgentDefinition = {
      id: "x",
      name: "X",
      emoji: "🤖",
      sourceId: "tavily",
      description: "d",
      category: "discussions",
      queryTemplate: "q",
      sourceParams: {},
      intensityWeight: 1,
      minResultsToBeUseful: 1,
    };
    expect(def.category).toBe("discussions");
  });
});
