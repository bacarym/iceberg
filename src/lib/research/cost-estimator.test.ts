import { describe, it, expect } from "vitest";
import {
  estimateAgentCost,
  estimateRunCost,
  formatCost,
  formatDuration,
} from "./cost-estimator";
import type { PlannedAgent } from "@/types";

function makeAgent(id: string, sourceId: PlannedAgent["sourceId"], overrides?: Partial<PlannedAgent>): PlannedAgent {
  return {
    id,
    agentDefId: "x",
    name: "X",
    emoji: "🧪",
    sourceId,
    query: "q",
    focus: "f",
    status: "pending",
    addedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("cost-estimator", () => {
  describe("estimateAgentCost", () => {
    it("hn-algolia is free", () => {
      const est = estimateAgentCost(makeAgent("a", "hn-algolia"), "quick");
      expect(est.costUsd).toBe(0);
    });

    it("tavily is cheap", () => {
      const est = estimateAgentCost(makeAgent("a", "tavily"), "quick");
      expect(est.costUsd).toBeLessThan(0.02);
    });

    it("apify-youtube is the most expensive", () => {
      const yt = estimateAgentCost(makeAgent("a", "apify-youtube"), "deep");
      const reddit = estimateAgentCost(makeAgent("b", "apify-reddit"), "deep");
      expect(yt.costUsd).toBeGreaterThan(reddit.costUsd);
    });

    it("uses the hard $5 ceiling for TikTok deep research", () => {
      const estimate = estimateAgentCost(makeAgent("a", "apify-tiktok"), "deep");

      expect(estimate.costUsd).toBe(5);
      expect(estimate.durationSec).toBe(240);
    });

    it("respects the sourceParamsOverride.maxItems override", () => {
      const low = estimateAgentCost(
        makeAgent("a", "apify-reddit", { sourceParamsOverride: { maxItems: 5 } }),
        "deep",
      );
      const high = estimateAgentCost(
        makeAgent("a", "apify-reddit", { sourceParamsOverride: { maxItems: 50 } }),
        "deep",
      );
      expect(high.costUsd).toBeGreaterThan(low.costUsd);
    });

    it("mode=quick costs less than mode=deep for the same agent", () => {
      const quick = estimateAgentCost(makeAgent("a", "apify-reddit"), "quick");
      const deep = estimateAgentCost(makeAgent("a", "apify-reddit"), "deep");
      expect(deep.costUsd).toBeGreaterThan(quick.costUsd);
    });
  });

  describe("estimateRunCost", () => {
    it("total cost sums per-agent costs", () => {
      const run = {
        mode: "deep" as const,
        agents: [
          makeAgent("1", "apify-reddit"),
          makeAgent("2", "tavily"),
          makeAgent("3", "apify-twitter"),
        ],
      };
      const est = estimateRunCost(run);
      expect(est.totalCostUsd).toBeCloseTo(
        est.perAgent.reduce((s, a) => s + a.costUsd, 0),
        10,
      );
    });

    it("duration is the max of agent durations (parallel execution)", () => {
      const run = {
        mode: "deep" as const,
        agents: [
          makeAgent("1", "hn-algolia"),
          makeAgent("2", "apify-youtube"),
          makeAgent("3", "tavily"),
        ],
      };
      const est = estimateRunCost(run);
      const maxIndividual = est.perAgent.reduce((max, a) => Math.max(max, a.durationSec), 0);
      expect(est.estimatedDurationSec).toBe(maxIndividual);
    });

    it("quick 3-agent plan stays under $0.30", () => {
      const run = {
        mode: "quick" as const,
        agents: [
          makeAgent("1", "apify-reddit"),
          makeAgent("2", "hn-algolia"),
          makeAgent("3", "tavily"),
        ],
      };
      const est = estimateRunCost(run);
      expect(est.totalCostUsd).toBeLessThan(0.3);
    });

    it("deep 8-agent full catalog plan stays under $1.50", () => {
      const sources: Array<PlannedAgent["sourceId"]> = [
        "apify-reddit",
        "apify-reddit",
        "apify-twitter",
        "apify-twitter",
        "apify-youtube",
        "hn-algolia",
        "apify-producthunt",
        "tavily",
      ];
      const run = {
        mode: "deep" as const,
        agents: sources.map((s, i) => makeAgent(String(i), s)),
      };
      const est = estimateRunCost(run);
      expect(est.totalCostUsd).toBeLessThan(1.5);
    });
  });

  describe("formatters", () => {
    it("formatCost shows <$0.01 for sub-cent amounts", () => {
      expect(formatCost(0.002)).toBe("<$0.01");
      expect(formatCost(0.05)).toBe("$0.05");
      expect(formatCost(1.23)).toBe("$1.23");
    });

    it("formatDuration uses seconds then minutes", () => {
      expect(formatDuration(5)).toBe("~5s");
      expect(formatDuration(45)).toBe("~45s");
      expect(formatDuration(60)).toBe("~1m");
      expect(formatDuration(95)).toBe("~1m 35s");
    });
  });
});
