import { describe, expect, it } from "vitest";
import { getSourceSelectionValidationError, getResearchRunValidationError } from "./validation";
import { getAgentAvailabilityError } from "./source-availability";
import { normalizeDiscoveryState } from "@/lib/discovery";
import type { DiscoveryState, PlannedAgent, ResearchRun, SourceId } from "@/types";

const legacyAgent: PlannedAgent = {
  id: "old", agentDefId: "hn-discussions", sourceId: "hn-algolia", name: "HN",
  emoji: "x", query: "apps", focus: "apps", status: "done", addedAt: new Date().toISOString(),
};

describe("research source availability", () => {
  it.each(["hn-algolia", "apify-producthunt"])("rejects the retired source %s in new plans and execution", (sourceId) => {
    expect(getSourceSelectionValidationError([sourceId], false, "deep")).toMatch(/no longer available/i);
    expect(getAgentAvailabilityError({ ...legacyAgent, sourceId: sourceId as SourceId })).toMatch(/no longer available/i);
  });

  it("keeps a historical report readable", () => {
    const run: ResearchRun = { id: "old-run", projectId: "p", topic: "apps", mode: "quick", modelId: "gpt-5.6-luna", status: "done", agents: [legacyAgent], allowedSources: ["hn-algolia"], estimatedCostUsd: 0, createdAt: new Date().toISOString() };
    expect(getResearchRunValidationError(run)).toBeNull();
  });

  it("allows new sources with an explicit country, but rejects missing market parameters at execution", () => {
    expect(getSourceSelectionValidationError(["app-store", "apify-meta-ads"], false, "quick")).toBeNull();
    const agent = { ...legacyAgent, sourceId: "app-store" as SourceId, agentDefId: "app-store-competitors" };
    expect(getAgentAvailabilityError(agent)).toMatch(/country/i);
    expect(getAgentAvailabilityError({ ...agent, sourceParamsOverride: { country: "FR" } })).toBeNull();
  });

  it("returns retired selections to source choice without inventing consent for replacements", () => {
    const old: DiscoveryState = { stage: "ready", brief: "Five US apps", selectedSources: ["apify-reddit", "apify-producthunt"], recommendedSources: ["apify-producthunt", "apify-reddit"], allowWebFallback: false };
    const recovered = normalizeDiscoveryState(old);
    expect(recovered).toEqual({ ...old, stage: "choosing_sources", selectedSources: [], recommendedSources: ["apify-reddit"] });
    const current: DiscoveryState = { ...old, selectedSources: ["apify-reddit"], recommendedSources: ["apify-reddit"] };
    expect(normalizeDiscoveryState(current)).toBe(current);
    expect(normalizeDiscoveryState({ ...old, selectedSources: ["unknown"] })).toBeUndefined();
  });
});
