import { describe, it, expect, beforeEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ResearchRun, SourceItem } from "@/types";
import { configureRunStore, readRun } from "./run-store";
import { runPlan } from "./orchestrator";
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
