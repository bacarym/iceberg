import { describe, expect, it } from "vitest";
import type { PlannedAgent, ResearchRun } from "@/types";
import {
  agentMaxItems,
  announceThemedPlan,
  applyMaxItemsToRun,
  formatPlanForRevision,
  themesFromAgents,
} from "./theme-agents";

function agent(partial: Partial<PlannedAgent> & Pick<PlannedAgent, "id">): PlannedAgent {
  return {
    agentDefId: "reddit-complaints",
    name: "Reddit Complaints Hunter",
    emoji: "😤",
    sourceId: "apify-reddit",
    query: "ghosting problems",
    focus: "sudden endings",
    status: "pending",
    addedAt: "2026-08-25T12:00:00.000Z",
    ...partial,
  };
}

describe("themesFromAgents", () => {
  it("exposes the chosen App Store country and result cap in the plan", () => {
    const themes = themesFromAgents([agent({ id: "apps-fr", sourceId: "app-store", agentDefId: "app-store-reviews", sourceParamsOverride: { country: "FR", maxItems: 300 } })]);
    expect(themes[0].sources[0]).toMatchObject({ label: "App Store · FR", maxItems: 50 });
  });
  it("groups catalog agents into themed cards with source icons and caps", () => {
    const themes = themesFromAgents([
      agent({
        id: "ag-1",
        themeId: "ghosting",
        themeTitle: "Ghosting and sudden endings",
        sourceParamsOverride: { maxItems: 40 },
      }),
      agent({
        id: "ag-2",
        themeId: "ghosting",
        themeTitle: "Ghosting and sudden endings",
        agentDefId: "twitter-rants",
        sourceId: "apify-twitter",
        sourceParamsOverride: { maxItems: 80 },
      }),
      agent({
        id: "ag-3",
        themeId: "workarounds",
        themeTitle: "Workarounds people cobble together",
        agentDefId: "youtube-reviews",
        sourceId: "apify-youtube",
        sourceParamsOverride: { maxItems: 20 },
      }),
    ]);

    expect(themes).toHaveLength(2);
    expect(themes[0]).toMatchObject({
      id: "ghosting",
      title: "Ghosting and sudden endings",
      status: "ready",
    });
    expect(themes[0].sources.map((source) => source.id)).toEqual(["ag-1", "ag-2"]);
    expect(themes[0].sources[0]).toMatchObject({
      sourceId: "apify-reddit",
      label: "Reddit",
      maxItems: 40,
    });
    expect(themes[1].title).toBe("Workarounds people cobble together");
  });

  it("maps running and done agents onto live source counts", () => {
    const themes = themesFromAgents([
      agent({
        id: "ag-1",
        themeId: "ghosting",
        themeTitle: "Ghosting",
        status: "done",
        result: {
          itemsCount: 29,
          durationMs: 1000,
          costEstimateUsd: 0.1,
          items: [],
          warnings: [],
        },
      }),
      agent({
        id: "ag-2",
        themeId: "ghosting",
        themeTitle: "Ghosting",
        agentDefId: "twitter-rants",
        sourceId: "apify-twitter",
        status: "running",
      }),
    ]);

    expect(themes[0].status).toBe("running");
    expect(themes[0].sources[0]).toMatchObject({
      status: "completed",
      found: 29,
    });
    expect(themes[0].sources[1].status).toBe("running");
  });
});

describe("agentMaxItems", () => {
  it("uses the catalog default when no override is set", () => {
    expect(agentMaxItems(agent({ id: "ag-1" }))).toBe(20);
  });

  it("clamps overrides into 1–1000", () => {
    expect(agentMaxItems(agent({
      id: "ag-1",
      sourceParamsOverride: { maxItems: 0 },
    }))).toBe(1);
    expect(agentMaxItems(agent({
      id: "ag-1",
      sourceParamsOverride: { maxItems: 1001 },
    }))).toBe(1000);
  });
});

describe("applyMaxItemsToRun", () => {
  it("writes the clamped cap onto the matching agent and refreshes cost", () => {
    const run: ResearchRun = {
      id: "run-1",
      projectId: "p1",
      topic: "ghosting",
      mode: "deep",
      status: "draft",
      agents: [
        agent({ id: "ag-1", sourceParamsOverride: { maxItems: 20, sort: "top" } }),
      ],
      estimatedCostUsd: 0.12,
      createdAt: "2026-08-25T12:00:00.000Z",
    };

    const next = applyMaxItemsToRun(run, "ag-1", 1000);
    expect(next.agents[0].sourceParamsOverride).toEqual({
      maxItems: 1000,
      sort: "top",
    });
    expect(next.estimatedCostUsd).toBeGreaterThan(run.estimatedCostUsd);
  });
});

describe("announceThemedPlan", () => {
  it("lists theme titles in plain language", () => {
    expect(
      announceThemedPlan([
        { id: "a", title: "Ghosting", status: "ready", sources: [] },
        { id: "b", title: "Workarounds", status: "ready", sources: [] },
      ]),
    ).toContain("Ghosting");
  });
});

describe("formatPlanForRevision", () => {
  it("summarizes themes so the planner can revise them", () => {
    const summary = formatPlanForRevision({
      id: "run-1",
      projectId: "p1",
      topic: "ghosting",
      mode: "deep",
      status: "draft",
      agents: [
        agent({
          id: "ag-1",
          themeId: "ghosting",
          themeTitle: "Ghosting",
          sourceParamsOverride: { maxItems: 40 },
        }),
      ],
      estimatedCostUsd: 0.2,
      createdAt: "2026-08-25T12:00:00.000Z",
    });
    expect(summary).toContain("Ghosting");
    expect(summary).toContain("reddit-complaints");
    expect(summary).toContain("40");
  });
});
