import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProjectStore } from "./project-store";
import type { DiscoveryState, ResearchRun, ResearchReport } from "@/types";

const choosing: DiscoveryState = {
  stage: "choosing_sources", brief: "Cinq apps simples aux US",
  recommendedSources: ["apify-reddit"], selectedSources: [], allowWebFallback: false,
};

describe("discovery persistence", () => {
  beforeEach(() => {
    useProjectStore.setState({ projects: [], currentProjectId: null, loadingProjectIds: [],
      isLoading: false, topic: "", chatErrorsByProject: {} });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("persists source choice on the originating project and forwards it on the next turn", async () => {
    const a = useProjectStore.getState().createProject("A");
    const b = useProjectStore.getState().createProject("B");
    useProjectStore.getState().loadProject(a);
    const provider = vi.fn().mockResolvedValue(Response.json({
      message: "Où chercher ?", discovery: choosing, nextPhase: "research", documentUpdates: [],
    }));
    vi.stubGlobal("fetch", provider);
    await useProjectStore.getState().processUserMessage("Cinq apps simples aux US");
    expect(useProjectStore.getState().projects.find(p => p.id === a)?.discovery).toEqual(choosing);
    expect(useProjectStore.getState().projects.find(p => p.id === b)?.discovery).toBeUndefined();
    await useProjectStore.getState().processUserMessage("Reddit seulement");
    expect(JSON.parse(provider.mock.calls[1][1].body).discovery).toEqual(choosing);
  });

  it("returns to framing when a research-phase correction needs clarification", async () => {
    const a = useProjectStore.getState().createProject("A");
    useProjectStore.getState().setPhase("research");
    const state = { ...choosing, stage: "clarifying" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      message: "Quel marché maintenant ?", discovery: state, nextPhase: "ideation", documentUpdates: [],
    })));
    await useProjectStore.getState().processUserMessage("Finalement changeons de marché");
    const project = useProjectStore.getState().projects.find(p => p.id === a);
    expect(project?.currentPhase).toBe("ideation");
    expect(project?.phases).toEqual({ ideation: "current", research: "locked", solution: "locked" });
  });

  it("persists delayed run updates on their own project and does not publish a failed report", () => {
    const a = useProjectStore.getState().createProject("A");
    const b = useProjectStore.getState().createProject("B");
    const run: ResearchRun = {
      id: "run-a", projectId: a, topic: "Simple apps", mode: "deep", modelId: "gpt-5.6-luna",
      status: "running", agents: [], estimatedCostUsd: 0, createdAt: new Date().toISOString(),
    };
    useProjectStore.getState().createResearchRun(run);
    expect(useProjectStore.getState().projects.find(p => p.id === a)?.researchRuns?.[0]).toEqual(run);
    expect(useProjectStore.getState().projects.find(p => p.id === b)?.researchRuns).toBeUndefined();
    const report: ResearchReport = {
      title: "Stale report", report: "Stale report", agents: [], insights: [], topProblems: [],
      stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 }, completedAt: new Date(),
    };
    useProjectStore.getState().updateResearchRun(run.id, { status: "failed", report });
    const updated = useProjectStore.getState().projects.find(p => p.id === a);
    expect(updated?.researchRuns?.[0].status).toBe("failed");
    expect(updated?.researchReport).toBeUndefined();
  });
});
