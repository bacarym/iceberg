import { describe, it, expect, beforeEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ResearchRun, SourceItem } from "@/types";
import { configureRunStore, readRun } from "./run-store";
import { runPlan, runSingleAgent, finalizeRunState } from "./orchestrator";
import { resetRegistry, registerSource } from "./sources";

function makeRun(): ResearchRun {
  return {
    id: "run_test",
    projectId: "p1",
    topic: "Ledger",
    mode: "quick",
    status: "draft",
    agents: [
      {
        id: "ag_1",
        agentDefId: "reddit-complaints",
        name: "Reddit",
        emoji: "😤",
        sourceId: "apify-reddit",
        query: "Ledger problems",
        focus: "complaints",
        status: "pending",
        addedAt: new Date().toISOString(),
      },
    ],
    estimatedCostUsd: 0.1,
    createdAt: new Date().toISOString(),
  };
}

describe("orchestrator.runPlan", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "orch-"));
    configureRunStore({ dir: tmp });
    resetRegistry();
  });

  it("runs each agent, stores result, marks run done", async () => {
    const items: SourceItem[] = [
      { title: "t", url: "u", content: "c", domain: "reddit.com", sourceId: "apify-reddit" },
    ];
    registerSource({
      id: "apify-reddit",
      displayName: "mock-reddit",
      estimateCost: () => 0.05,
      fetch: async () => ({ items, costUsd: 0.03, durationMs: 10, warnings: [] }),
    });

    const analyzeMock = vi.fn().mockResolvedValue({
      keyProblems: ["Firmware bugs"],
      userQuotes: [],
      patterns: [],
      intensity: 6,
      summary: "bugs reported",
    });
    const synthesizeMock = vi.fn().mockResolvedValue({
      report: "# Report",
      title: "Ledger",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 1, totalTimeMs: 10, agentCount: 1 },
      completedAt: new Date(),
    });

    await runPlan(makeRun(), { analyzeAgent: analyzeMock, synthesize: synthesizeMock });

    const persisted = await readRun("run_test");
    expect(persisted?.status).toBe("done");
    expect(persisted?.agents[0].status).toBe("done");
    expect(persisted?.agents[0].result?.analysis?.intensity).toBe(6);
    expect(persisted?.report?.title).toBe("Ledger");
    rmSync(tmp, { recursive: true, force: true });
  });

  it("marks agent error and run partial on source failure with no tavily fallback items", async () => {
    registerSource({
      id: "apify-reddit",
      displayName: "mock",
      estimateCost: () => 0,
      fetch: async () => {
        throw new Error("boom");
      },
    });
    registerSource({
      id: "tavily",
      displayName: "mock-tavily",
      estimateCost: () => 0.005,
      fetch: async () => ({ items: [], costUsd: 0, durationMs: 1, warnings: [] }),
    });

    const base = makeRun();
    const run: ResearchRun = {
      ...base,
      id: "run_fail",
      agents: [
        base.agents[0],
        { ...base.agents[0], id: "ag_2", sourceId: "tavily", agentDefId: "generic-web" },
      ],
    };

    const synth = vi.fn().mockResolvedValue({
      report: "partial",
      title: "Ledger",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
      completedAt: new Date(),
    });

    await runPlan(run, { analyzeAgent: vi.fn().mockResolvedValue(undefined), synthesize: synth });

    const persisted = await readRun("run_fail");
    expect(persisted?.agents[0].status).toBe("error");
    expect(persisted?.agents[1].status).toBe("done");
    expect(persisted?.status).toBe("partial");
    rmSync(tmp, { recursive: true, force: true });
  });

  it("auto-falls back to Tavily when primary returns zero items", async () => {
    const tavilyItems: SourceItem[] = [
      {
        title: "Reddit thread via Tavily",
        url: "https://reddit.com/r/x/comments/abc",
        content: "found via tavily",
        domain: "reddit.com",
        sourceId: "tavily",
      },
    ];
    registerSource({
      id: "apify-reddit",
      displayName: "primary-empty",
      estimateCost: () => 0.02,
      fetch: async () => ({ items: [], costUsd: 0.02, durationMs: 10, warnings: ["empty"] }),
    });
    registerSource({
      id: "tavily",
      displayName: "tavily-fallback",
      estimateCost: () => 0.005,
      fetch: async () => ({ items: tavilyItems, costUsd: 0.005, durationMs: 10, warnings: [] }),
    });

    const analyze = vi.fn().mockResolvedValue({
      keyProblems: ["fallback problem"],
      userQuotes: [],
      patterns: [],
      intensity: 4,
      summary: "ok",
    });
    const synth = vi.fn().mockResolvedValue({
      report: "r",
      title: "t",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 1, totalTimeMs: 10, agentCount: 1 },
      completedAt: new Date(),
    });

    await runPlan(makeRun(), { analyzeAgent: analyze, synthesize: synth });

    const persisted = await readRun("run_test");
    expect(persisted?.agents[0].status).toBe("done");
    expect(persisted?.agents[0].result?.itemsCount).toBe(1);
    expect(persisted?.agents[0].result?.fallbackUsed).toBe("tavily");
    expect(persisted?.agents[0].result?.warnings?.some((w) => w.includes("Fell back"))).toBe(true);
    rmSync(tmp, { recursive: true, force: true });
  });

  it("auto-falls back to Tavily when primary throws an error", async () => {
    const tavilyItems: SourceItem[] = [
      { title: "rescue", url: "https://reddit.com/x", content: "x", domain: "reddit.com", sourceId: "tavily" },
    ];
    registerSource({
      id: "apify-reddit",
      displayName: "primary-boom",
      estimateCost: () => 0.02,
      fetch: async () => {
        throw new Error("actor crashed");
      },
    });
    registerSource({
      id: "tavily",
      displayName: "tavily-rescue",
      estimateCost: () => 0.005,
      fetch: async () => ({ items: tavilyItems, costUsd: 0.005, durationMs: 10, warnings: [] }),
    });

    const analyze = vi.fn().mockResolvedValue(undefined);
    const synth = vi.fn().mockResolvedValue({
      report: "r",
      title: "t",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 1, totalTimeMs: 10, agentCount: 1 },
      completedAt: new Date(),
    });

    await runPlan(makeRun(), { analyzeAgent: analyze, synthesize: synth });

    const persisted = await readRun("run_test");
    expect(persisted?.agents[0].status).toBe("done");
    expect(persisted?.agents[0].result?.fallbackUsed).toBe("tavily");
    expect(persisted?.agents[0].result?.warnings?.some((w) => w.includes("Primary source"))).toBe(true);
    rmSync(tmp, { recursive: true, force: true });
  });

  it("does NOT fall back when the primary source itself is Tavily", async () => {
    let tavilyCalls = 0;
    registerSource({
      id: "tavily",
      displayName: "tavily-only",
      estimateCost: () => 0.005,
      fetch: async () => {
        tavilyCalls++;
        return { items: [], costUsd: 0.005, durationMs: 10, warnings: [] };
      },
    });

    const base = makeRun();
    const run: ResearchRun = {
      ...base,
      agents: [{ ...base.agents[0], sourceId: "tavily", agentDefId: "generic-web" }],
    };

    const analyze = vi.fn().mockResolvedValue(undefined);
    const synth = vi.fn().mockResolvedValue({
      report: "r",
      title: "t",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
      completedAt: new Date(),
    });

    await runPlan(run, { analyzeAgent: analyze, synthesize: synth });

    // Tavily itself should be called exactly once — no fallback loop
    expect(tavilyCalls).toBe(1);
    rmSync(tmp, { recursive: true, force: true });
  });
});

describe("orchestrator.runSingleAgent", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "orch-one-"));
    configureRunStore({ dir: tmp });
    resetRegistry();
  });

  it("updates only the targeted agent and leaves siblings untouched", async () => {
    const items: SourceItem[] = [
      { title: "t", url: "u", content: "c", domain: "reddit.com", sourceId: "apify-reddit" },
    ];
    registerSource({
      id: "apify-reddit",
      displayName: "mock-reddit",
      estimateCost: () => 0.05,
      fetch: async () => ({ items, costUsd: 0.03, durationMs: 10, warnings: [] }),
    });

    const base = makeRun();
    const run: ResearchRun = {
      ...base,
      id: "run_single",
      agents: [
        { ...base.agents[0], id: "ag_target", status: "pending" },
        {
          ...base.agents[0],
          id: "ag_other",
          status: "done",
          result: {
            itemsCount: 5,
            durationMs: 100,
            costEstimateUsd: 0.02,
            items: [],
            analysis: {
              keyProblems: ["existing"],
              userQuotes: [],
              patterns: [],
              intensity: 7,
              summary: "prev",
            },
          },
        },
      ],
    };

    const analyzeMock = vi.fn().mockResolvedValue({
      keyProblems: ["fresh"],
      userQuotes: [],
      patterns: [],
      intensity: 6,
      summary: "new",
    });
    const synthesizeMock = vi.fn().mockResolvedValue({
      report: "",
      title: "",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
      completedAt: new Date(),
    });

    const target = run.agents[0];
    await runSingleAgent(run, target, {
      analyzeAgent: analyzeMock,
      synthesize: synthesizeMock,
    });

    expect(run.agents[0].status).toBe("done");
    expect(run.agents[0].result?.analysis?.summary).toBe("new");
    // sibling must remain untouched by runSingleAgent itself
    expect(run.agents[1].status).toBe("done");
    expect(run.agents[1].result?.analysis?.summary).toBe("prev");
    // synthesize must NOT have been invoked by runSingleAgent (only by finalize)
    expect(synthesizeMock).not.toHaveBeenCalled();

    rmSync(tmp, { recursive: true, force: true });
  });
});

describe("orchestrator.finalizeRunState", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "orch-final-"));
    configureRunStore({ dir: tmp });
    resetRegistry();
  });

  function doneAgent(id: string): ResearchRun["agents"][number] {
    return {
      id,
      agentDefId: "reddit-complaints",
      name: "r",
      emoji: "😤",
      sourceId: "apify-reddit",
      query: "q",
      focus: "f",
      addedAt: new Date().toISOString(),
      status: "done",
      result: {
        itemsCount: 3,
        durationMs: 12,
        costEstimateUsd: 0.05,
        items: [],
      },
    };
  }

  function errorAgent(id: string): ResearchRun["agents"][number] {
    return {
      id,
      agentDefId: "reddit-complaints",
      name: "r",
      emoji: "😤",
      sourceId: "apify-reddit",
      query: "q",
      focus: "f",
      addedAt: new Date().toISOString(),
      status: "error",
      result: {
        itemsCount: 0,
        durationMs: 1,
        costEstimateUsd: 0,
        items: [],
        error: "boom",
      },
    };
  }

  it("marks run done when every agent succeeded and synthesizes", async () => {
    const synth = vi.fn().mockResolvedValue({
      report: "r",
      title: "t",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
      completedAt: new Date(),
    });
    const run: ResearchRun = {
      id: "run_done",
      projectId: "p",
      topic: "T",
      mode: "quick",
      status: "running",
      agents: [doneAgent("a"), doneAgent("b")],
      estimatedCostUsd: 0.1,
      createdAt: new Date().toISOString(),
    };

    await finalizeRunState(run, { analyzeAgent: vi.fn(), synthesize: synth });

    expect(run.status).toBe("done");
    expect(synth).toHaveBeenCalledOnce();
    expect(run.report?.title).toBe("t");
    expect(run.actualCostUsd).toBeCloseTo(0.1, 5);
    expect(run.completedAt).toBeDefined();
    rmSync(tmp, { recursive: true, force: true });
  });

  it("marks run partial when some agents failed and still synthesizes", async () => {
    const synth = vi.fn().mockResolvedValue({
      report: "r",
      title: "partial",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
      completedAt: new Date(),
    });
    const run: ResearchRun = {
      id: "run_partial",
      projectId: "p",
      topic: "T",
      mode: "quick",
      status: "running",
      agents: [doneAgent("a"), errorAgent("b")],
      estimatedCostUsd: 0.1,
      createdAt: new Date().toISOString(),
    };

    await finalizeRunState(run, { analyzeAgent: vi.fn(), synthesize: synth });

    expect(run.status).toBe("partial");
    expect(synth).toHaveBeenCalledOnce();
    expect(run.report?.title).toBe("partial");
    rmSync(tmp, { recursive: true, force: true });
  });

  it("marks run failed when all agents failed and does NOT synthesize", async () => {
    const synth = vi.fn().mockResolvedValue({
      report: "",
      title: "",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
      completedAt: new Date(),
    });
    const run: ResearchRun = {
      id: "run_failed",
      projectId: "p",
      topic: "T",
      mode: "quick",
      status: "running",
      agents: [errorAgent("a"), errorAgent("b")],
      estimatedCostUsd: 0.1,
      createdAt: new Date().toISOString(),
    };

    await finalizeRunState(run, { analyzeAgent: vi.fn(), synthesize: synth });

    expect(run.status).toBe("failed");
    expect(synth).not.toHaveBeenCalled();
    expect(run.report).toBeUndefined();
    rmSync(tmp, { recursive: true, force: true });
  });
});
