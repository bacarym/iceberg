import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProjectStore } from "./project-store";
import type { DiscoveryState, ResearchRun, ResearchReport } from "@/types";
import { IDEATION_WELCOME_MARKER } from "@/lib/ideation-welcome";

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

  it("recovers a saved retired-source choice before rendering and the next chat request", async () => {
    const id = useProjectStore.getState().createProject("Five app ideas");
    const retired: DiscoveryState = { ...choosing, stage: "ready", recommendedSources: ["hn-algolia"], selectedSources: ["hn-algolia"] };
    useProjectStore.setState((state) => ({ projects: state.projects.map(project => project.id === id ? { ...project, discovery: retired } : project) }));
    expect(useProjectStore.getState().getCurrentProject()?.discovery).toMatchObject({ stage: "choosing_sources", selectedSources: [] });
    const provider = vi.fn().mockResolvedValue(Response.json({ message: "Où chercher ?", discovery: choosing, nextPhase: "research", documentUpdates: [] }));
    vi.stubGlobal("fetch", provider);
    await useProjectStore.getState().processUserMessage("Continue");
    expect(JSON.parse(provider.mock.calls[0][1].body).discovery).toMatchObject({ stage: "choosing_sources", selectedSources: [], recommendedSources: [] });
  });

  it.each([false, true])("sends the initial topic once, including a project stuck at the welcome: %s", async (hasOldWelcome) => {
    const prompt = "Trouve moi des problèmes émergents, au moins 5 idées d’apps simples pour le marché US, avec une concurrence pas trop saturée.";
    useProjectStore.getState().createProject(prompt);
    if (hasOldWelcome) {
      useProjectStore.getState().addMessage("assistant", IDEATION_WELCOME_MARKER);
      useProjectStore.setState({ welcomeSent: true });
    }
    const provider = vi.fn().mockResolvedValue(Response.json({
      message: "Où veux-tu chercher ?", discovery: choosing, nextPhase: "research", documentUpdates: [],
    }));
    vi.stubGlobal("fetch", provider);
    await Promise.all([
      useProjectStore.getState().startDiscovery(),
      useProjectStore.getState().startDiscovery(),
    ]);
    expect(provider).toHaveBeenCalledTimes(1);
    const request = JSON.parse(provider.mock.calls[0][1].body);
    expect(request.messages.at(-1)).toMatchObject({ role: "user", content: prompt });
    const project = useProjectStore.getState().getCurrentProject();
    expect(project?.initialRequestSent).toBe(true);
    expect(project?.messages.filter(m => m.role === "user")).toHaveLength(1);
    expect(project?.discovery?.stage).toBe("choosing_sources");
  });

  it("does not auto-submit again after an initial failure or while preparing a manual retry", async () => {
    useProjectStore.getState().createProject("Five simple US apps");
    const provider = vi.fn().mockResolvedValue(Response.json({ error: "Unavailable" }, { status: 503 }));
    vi.stubGlobal("fetch", provider);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await useProjectStore.getState().startDiscovery();
      const draft = useProjectStore.getState().prepareChatRetry();
      expect(draft?.content).toBe("Five simple US apps");
      await useProjectStore.getState().startDiscovery();
      expect(provider).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });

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
