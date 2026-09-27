import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type {
  AgentRunResult,
  PlannedAgent,
  ResearchReport,
  ResearchRun,
} from "@/types";
import { createCatalogTikTokQueryPlan } from "@/lib/research/tiktok-query-plan";

const mocks = vi.hoisted(() => ({
  readRun: vi.fn(),
  writeRun: vi.fn(),
  mutateRun: vi.fn(),
  runPlan: vi.fn(),
  runSingleAgent: vi.fn(),
  finalizeRunState: vi.fn(),
  analyzeAgent: vi.fn(),
  synthesize: vi.fn(),
  bootstrapSources: vi.fn(),
  maybeCleanup: vi.fn(),
  startRunCancellationScope: vi.fn(),
  hasActiveRunCancellationScope: vi.fn(),
  cancelRunScope: vi.fn(),
  clearRunCancellationScope: vi.fn(),
}));

vi.mock("@/lib/research/run-store", () => ({
  readRun: mocks.readRun,
  writeRun: mocks.writeRun,
  mutateRun: mocks.mutateRun,
}));
vi.mock("@/lib/research/orchestrator", () => ({
  runPlan: mocks.runPlan,
  runSingleAgent: mocks.runSingleAgent,
  finalizeRunState: mocks.finalizeRunState,
}));
vi.mock("@/lib/research/synthesizer", () => ({
  analyzeAgent: mocks.analyzeAgent,
  synthesize: mocks.synthesize,
}));
vi.mock("@/lib/research/sources/bootstrap", () => ({
  bootstrapSources: mocks.bootstrapSources,
}));
vi.mock("@/lib/research/cleanup-scheduler", () => ({
  maybeCleanup: mocks.maybeCleanup,
}));
vi.mock("@/lib/research/run-cancellation", () => ({
  startRunCancellationScope: mocks.startRunCancellationScope,
  hasActiveRunCancellationScope: mocks.hasActiveRunCancellationScope,
  cancelRunScope: mocks.cancelRunScope,
  clearRunCancellationScope: mocks.clearRunCancellationScope,
}));

import { POST } from "./route";

interface HookSet {
  analyzeAgent: (
    agent: PlannedAgent,
    items: AgentRunResult["items"],
  ) => Promise<AgentRunResult["analysis"] | undefined>;
  synthesize: (run: ResearchRun) => Promise<ResearchReport>;
}

const agent: PlannedAgent = {
  id: "agent-1",
  agentDefId: "generic-web",
  name: "Web",
  emoji: "🌐",
  sourceId: "tavily",
  query: "wallet problems",
  focus: "complaints",
  status: "pending",
  addedAt: "2026-08-21T12:00:00.000Z",
};

const run: ResearchRun = {
  id: "run-1",
  projectId: "project-1",
  topic: "wallet problems",
  mode: "deep",
  modelId: "gpt-5.6-luna",
  status: "draft",
  agents: [agent],
  estimatedCostUsd: 0.1,
  createdAt: "2026-08-21T12:00:00.000Z",
};

function makeTikTokAgent(id = "tiktok-1"): PlannedAgent {
  return {
    ...agent,
    id,
    agentDefId: "tiktok-signal-intelligence",
    sourceId: "apify-tiktok",
    tiktokQueryPlan: createCatalogTikTokQueryPlan("wallet problems"),
  };
}

function request(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/research/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function installSerializedRunState(initialRun: ResearchRun) {
  let persisted = structuredClone(initialRun);
  let mutationTail = Promise.resolve();

  mocks.readRun.mockImplementation(async () => structuredClone(persisted));
  mocks.writeRun.mockImplementation(async (next: ResearchRun) => {
    persisted = structuredClone(next);
  });
  mocks.mutateRun.mockImplementation(
    (
      runId: string,
      mutate: (
        current: ResearchRun | null,
      ) => ResearchRun | undefined | Promise<ResearchRun | undefined>,
    ) => {
      const operation = mutationTail.then(async () => {
        const current = persisted.id === runId ? structuredClone(persisted) : null;
        const next = await mutate(current);
        if (next !== undefined) persisted = structuredClone(next);
        return {
          run: next === undefined ? current : structuredClone(next),
          written: next !== undefined,
        };
      });
      mutationTail = operation.then(
        () => undefined,
        () => undefined,
      );
      return operation;
    },
  );

  return {
    getPersisted: () => structuredClone(persisted),
    setPersisted: (next: ResearchRun) => {
      persisted = structuredClone(next);
    },
  };
}

describe("POST /api/research/run model propagation", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.writeRun.mockResolvedValue(undefined);
    mocks.mutateRun.mockImplementation(
      async (
        runId: string,
        mutate: (
          current: ResearchRun | null,
        ) => ResearchRun | undefined | Promise<ResearchRun | undefined>,
      ) => {
        const current = (await mocks.readRun(runId)) ?? null;
        const next = await mutate(current);
        if (next !== undefined) await mocks.writeRun(next);
        return {
          run: next ?? current,
          written: next !== undefined,
        };
      },
    );
    mocks.analyzeAgent.mockResolvedValue(undefined);
    mocks.synthesize.mockResolvedValue({ title: "report" });
    mocks.startRunCancellationScope.mockReturnValue(
      new AbortController().signal,
    );
    mocks.hasActiveRunCancellationScope.mockReturnValue(false);
    mocks.runPlan.mockImplementation(
      async (selectedRun: ResearchRun, hooks: HookSet) => {
        await hooks.analyzeAgent(selectedRun.agents[0], []);
        await hooks.synthesize(selectedRun);
      },
    );
    mocks.runSingleAgent.mockImplementation(
      async (
        _selectedRun: ResearchRun,
        selectedAgent: PlannedAgent,
        hooks: HookSet,
      ) => {
        await hooks.analyzeAgent(selectedAgent, []);
      },
    );
    mocks.finalizeRunState.mockImplementation(
      async (selectedRun: ResearchRun, hooks: HookSet) => {
        await hooks.synthesize(selectedRun);
      },
    );
  });

  it.each([
    { allowedSources: undefined, allowWebFallback: false },
    { allowedSources: ["tavily", "apify-reddit"], allowWebFallback: false },
    { allowedSources: ["tavily"], allowWebFallback: true },
    { allowedSources: ["tavily"], allowWebFallback: undefined },
  ])("rejects attempts to change a persisted source policy at start: %j", async (change) => {
    const persisted: ResearchRun = { ...run, allowedSources: ["tavily"], allowWebFallback: false };
    mocks.readRun.mockResolvedValue(persisted);
    const response = await POST(request({
      action: "start", runId: run.id, payload: { run: { ...persisted, ...change } },
    }));
    expect(response.status).toBe(409);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runPlan).not.toHaveBeenCalled();
  });

  it.each(["hn-algolia", "apify-producthunt"] as const)("rejects retired %s at start, add and rerun boundaries", async (sourceId) => {
    const retiredAgent = { ...agent, sourceId, agentDefId: sourceId === "hn-algolia" ? "hn-discussions" : "producthunt-launches" };
    mocks.readRun.mockResolvedValue({ ...run, agents: [retiredAgent] });
    const start = await POST(request({ action: "start", runId: run.id, payload: { run: { ...run, agents: [retiredAgent] } } }));
    expect(start.status).toBe(400);
    expect((await start.json()).error).toMatch(/no longer available/i);
    mocks.readRun.mockResolvedValue({ ...run, agents: [retiredAgent], status: "done" });
    const rerun = await POST(request({ action: "rerun-agent", runId: run.id, agentId: agent.id }));
    expect(rerun.status).toBe(400);
    expect((await rerun.json()).error).toMatch(/no longer available/i);
    mocks.readRun.mockResolvedValue({ ...run, status: "done" });
    const add = await POST(request({ action: "add-agent", runId: run.id, agent: { ...retiredAgent, id: "retired-added" } }));
    expect(add.status).toBe(400);
    expect((await add.json()).error).toMatch(/no longer available/i);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runPlan).not.toHaveBeenCalled();
    expect(mocks.runSingleAgent).not.toHaveBeenCalled();
  });

  it("rejects an edited start agent outside the selected sources", async () => {
    const persisted: ResearchRun = { ...run, allowedSources: ["tavily"], allowWebFallback: false };
    mocks.readRun.mockResolvedValue(persisted);
    const response = await POST(request({
      action: "start", runId: run.id, payload: { run: {
        ...persisted,
        agents: [{ ...agent, sourceId: "apify-reddit", agentDefId: "reddit-complaints" }],
      } },
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/selected sources/i);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runPlan).not.toHaveBeenCalled();
  });

  it("rejects adding an agent outside the selected sources", async () => {
    mocks.readRun.mockResolvedValue({ ...run, status: "done", allowedSources: ["tavily"], allowWebFallback: false });
    const response = await POST(request({
      action: "add-agent", runId: run.id,
      agent: { ...agent, id: "reddit-added", sourceId: "apify-reddit", agentDefId: "reddit-complaints" },
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/selected sources/i);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runSingleAgent).not.toHaveBeenCalled();
  });

  it("rejects rerunning a persisted agent outside the selected sources", async () => {
    mocks.readRun.mockResolvedValue({ ...run, status: "done", allowedSources: ["apify-reddit"], allowWebFallback: false });
    const response = await POST(request({ action: "rerun-agent", runId: run.id, agentId: agent.id }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/selected sources/i);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runSingleAgent).not.toHaveBeenCalled();
  });

  it.each([{ allowedSources: [] }, { allowedSources: ["unknown"] }, { allowedSources: ["tavily", "tavily"] }, { allowedSources: null }])("rejects malformed run source policies: %j", async ({ allowedSources }) => {
    const response = await POST(request({
      action: "start", runId: run.id, payload: { run: { ...run, allowedSources } },
    }));
    expect(response.status).toBe(400);
    expect(mocks.runPlan).not.toHaveBeenCalled();
    expect(mocks.writeRun).not.toHaveBeenCalled();
  });

  it("binds the run model to analysis and synthesis hooks", async () => {
    const response = await POST(
      request({
        action: "start",
        runId: run.id,
        payload: { run },
      }),
    );

    expect(response.status).toBe(200);
    await vi.waitFor(() => expect(mocks.runPlan).toHaveBeenCalledTimes(1));
    expect(mocks.analyzeAgent).toHaveBeenCalledWith(
      agent,
      [],
      "gpt-5.6-luna",
      undefined,
    );
    expect(mocks.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ id: run.id }),
      "gpt-5.6-luna",
    );
    expect(mocks.startRunCancellationScope).toHaveBeenCalledWith(run.id);
    expect(mocks.runPlan.mock.calls[0][2]).toBeInstanceOf(AbortSignal);
    await vi.waitFor(() =>
      expect(mocks.clearRunCancellationScope).toHaveBeenCalledWith(
        run.id,
        expect.any(AbortSignal),
      ),
    );
  });

  it("rejects an invalid persisted model before writing or executing the run", async () => {
    const response = await POST(
      request({
        action: "start",
        runId: run.id,
        payload: { run: { ...run, modelId: "invalid-model" } },
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runPlan).not.toHaveBeenCalled();
  });

  it("preserves an explicit historical Gemini model for a started run", async () => {
    const historicalRun = {
      ...run,
      modelId: "gemini-3.5-flash" as const,
    };

    const response = await POST(
      request({
        action: "start",
        runId: historicalRun.id,
        modelId: "gpt-5.6-luna",
        payload: { run: historicalRun },
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.writeRun).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: "gemini-3.5-flash" }),
    );
    await vi.waitFor(() => expect(mocks.runPlan).toHaveBeenCalledTimes(1));
    expect(mocks.analyzeAgent).toHaveBeenCalledWith(
      agent,
      [],
      "gemini-3.5-flash",
      undefined,
    );
    expect(mocks.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ id: historicalRun.id }),
      "gemini-3.5-flash",
    );
  });

  it("rejects a start payload whose model mismatches the persisted draft", async () => {
    mocks.readRun.mockResolvedValueOnce({
      ...run,
      modelId: "gemini-3.5-flash",
      status: "draft",
    });

    const response = await POST(
      request({
        action: "start",
        runId: run.id,
        payload: {
          run: {
            ...run,
            modelId: "gpt-5.6-luna",
          },
        },
      }),
    );

    expect(response.status).toBe(409);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runPlan).not.toHaveBeenCalled();
  });

  it("persists the default model before executing a legacy run", async () => {
    const legacyRun: ResearchRun = { ...run };
    delete legacyRun.modelId;

    const response = await POST(
      request({
        action: "start",
        runId: legacyRun.id,
        payload: { run: legacyRun },
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.writeRun).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: "gpt-5.6-luna" }),
    );
    await vi.waitFor(() => expect(mocks.runPlan).toHaveBeenCalledTimes(1));
    expect(mocks.analyzeAgent).toHaveBeenCalledWith(
      agent,
      [],
      "gpt-5.6-luna",
      undefined,
    );
  });

  it("uses the persisted run model when rerunning an agent", async () => {
    mocks.readRun.mockResolvedValueOnce({
      ...run,
      modelId: "gemini-3.5-flash",
      status: "done",
      agents: [{ ...agent, status: "done" }],
    });

    const response = await POST(
      request({
        action: "rerun-agent",
        runId: run.id,
        agentId: agent.id,
        modelId: "gpt-5.6-luna",
      }),
    );

    expect(response.status).toBe(200);
    await vi.waitFor(() =>
      expect(mocks.finalizeRunState).toHaveBeenCalledTimes(1),
    );
    expect(mocks.analyzeAgent).toHaveBeenCalledWith(
      expect.objectContaining({ id: agent.id }),
      [],
      "gemini-3.5-flash",
      undefined,
    );
    expect(mocks.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ id: run.id }),
      "gemini-3.5-flash",
    );
  });

  it("uses the persisted run model when adding an agent", async () => {
    mocks.readRun.mockResolvedValueOnce({
      ...run,
      modelId: "gpt-5.6-luna",
      status: "done",
      agents: [{ ...agent, status: "done" }],
    });
    const addedAgent = { ...agent, id: "agent-2" };

    const response = await POST(
      request({
        action: "add-agent",
        runId: run.id,
        modelId: "gemini-3.6-flash",
        agent: addedAgent,
      }),
    );

    expect(response.status).toBe(200);
    await vi.waitFor(() =>
      expect(mocks.finalizeRunState).toHaveBeenCalledTimes(1),
    );
    expect(mocks.analyzeAgent).toHaveBeenCalledWith(
      expect.objectContaining({ id: addedAgent.id }),
      [],
      "gpt-5.6-luna",
      undefined,
    );
    expect(mocks.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ id: run.id }),
      "gpt-5.6-luna",
    );
  });

  it.each([
    {
      action: "rerun-agent",
      body: {
        action: "rerun-agent",
        runId: run.id,
        agentId: agent.id,
      },
    },
    {
      action: "add-agent",
      body: {
        action: "add-agent",
        runId: run.id,
        agent: { ...agent, id: "agent-2" },
      },
    },
  ])(
    "invalidates stale report and terminal metadata before $action work",
    async ({ body }) => {
      mocks.readRun.mockResolvedValueOnce({
        ...run,
        status: "failed",
        agents: [{ ...agent, status: "done" }],
        report: {
          report: "# Old",
          title: "Old",
          agents: [],
          insights: [],
          topProblems: [],
          stats: { totalSources: 1, totalTimeMs: 1, agentCount: 1 },
          completedAt: new Date(),
        },
        error: "synthesis failed: old failure",
        completedAt: "2026-08-21T12:01:00.000Z",
        cancelledAt: "2026-08-21T12:00:30.000Z",
      });

      const response = await POST(request(body));

      expect(response.status).toBe(200);
      expect(mocks.writeRun).toHaveBeenCalledWith(
        expect.not.objectContaining({
          report: expect.anything(),
          error: expect.anything(),
          completedAt: expect.anything(),
          cancelledAt: expect.anything(),
        }),
      );
      expect(mocks.writeRun).toHaveBeenCalledWith(
        expect.objectContaining({ status: "running" }),
      );
    },
  );

  it.each([
    {
      name: "rerun-agent",
      body: {
        action: "rerun-agent",
        runId: run.id,
        agentId: agent.id,
      },
    },
    {
      name: "add-agent",
      body: {
        action: "add-agent",
        runId: run.id,
        agent: { ...agent, id: "agent-2" },
      },
    },
  ])(
    "rejects an invalid persisted model before $name executes",
    async ({ body }) => {
      mocks.readRun.mockResolvedValueOnce({
        ...run,
        modelId: "invalid-model",
        status: "done",
      });

      const response = await POST(request(body));

      expect(response.status).toBe(400);
      expect(mocks.writeRun).not.toHaveBeenCalled();
      expect(mocks.runSingleAgent).not.toHaveBeenCalled();
      expect(mocks.finalizeRunState).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      name: "unknown action",
      body: { action: "explode", runId: run.id },
    },
    {
      name: "non-string action",
      body: { action: 42, runId: run.id },
    },
    {
      name: "non-string runId",
      body: { action: "cancel", runId: 42 },
    },
    {
      name: "unsafe runId",
      body: { action: "cancel", runId: "../run-1" },
    },
    {
      name: "non-object body",
      body: null,
    },
  ])("rejects malformed action body: $name", async ({ body }) => {
    const response = await POST(request(body));

    expect(response.status).toBe(400);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runPlan).not.toHaveBeenCalled();
    expect(mocks.runSingleAgent).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "non-string projectId",
      candidate: { ...run, projectId: 42 },
    },
    {
      name: "unsupported mode",
      candidate: { ...run, mode: "turbo" },
    },
    {
      name: "unsupported status",
      candidate: { ...run, status: "queued" },
    },
    {
      name: "non-array agents",
      candidate: { ...run, agents: {} },
    },
    {
      name: "blank agent query",
      candidate: {
        ...run,
        agents: [{ ...agent, query: "   " }],
      },
    },
    {
      name: "unsupported agent status",
      candidate: {
        ...run,
        agents: [{ ...agent, status: "queued" }],
      },
    },
    {
      name: "unknown sourceId",
      candidate: {
        ...run,
        agents: [{ ...agent, sourceId: "unknown-source" }],
      },
    },
  ])("rejects malformed start run: $name", async ({ candidate }) => {
    const response = await POST(
      request({
        action: "start",
        runId: run.id,
        payload: { run: candidate },
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.startRunCancellationScope).not.toHaveBeenCalled();
    expect(mocks.runPlan).not.toHaveBeenCalled();
  });

  it("accepts a custom agent definition when its source is allowlisted", async () => {
    const customAgent = {
      ...agent,
      agentDefId: "my-private-research-agent",
    };

    const response = await POST(
      request({
        action: "start",
        runId: run.id,
        payload: { run: { ...run, agents: [customAgent] } },
      }),
    );

    expect(response.status).toBe(200);
    await vi.waitFor(() => expect(mocks.runPlan).toHaveBeenCalledTimes(1));
  });

  it("rejects invalid rerun options and ids before mutation", async () => {
    mocks.readRun.mockResolvedValue({
      ...run,
      status: "done",
      agents: [{ ...agent, status: "done" }],
    });

    const invalidMode = await POST(
      request({
        action: "rerun-agent",
        runId: run.id,
        agentId: agent.id,
        mode: "archive",
      }),
    );
    const invalidAgentId = await POST(
      request({
        action: "rerun-agent",
        runId: run.id,
        agentId: 42,
      }),
    );

    expect(invalidMode.status).toBe(400);
    expect(invalidAgentId.status).toBe(400);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runSingleAgent).not.toHaveBeenCalled();
  });

  it("rejects malformed added agents and persisted source ids", async () => {
    mocks.readRun.mockResolvedValueOnce({
      ...run,
      status: "done",
      agents: [
        {
          ...agent,
          status: "done",
          sourceId: "unknown-source",
        },
      ],
    });

    const addResponse = await POST(
      request({
        action: "add-agent",
        runId: run.id,
        agent: {
          ...agent,
          id: "agent-2",
          sourceId: "unknown-source",
        },
      }),
    );
    const rerunResponse = await POST(
      request({
        action: "rerun-agent",
        runId: run.id,
        agentId: agent.id,
      }),
    );

    expect(addResponse.status).toBe(400);
    expect(rerunResponse.status).toBe(400);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.runSingleAgent).not.toHaveBeenCalled();
  });

  it("aborts active work before persisting a cancelled run", async () => {
    mocks.readRun.mockResolvedValue({
      ...run,
      status: "running",
      agents: [{ ...agent, status: "running" }],
    });

    const response = await POST(
      request({ action: "cancel", runId: run.id }),
    );

    expect(response.status).toBe(200);
    expect(mocks.cancelRunScope).toHaveBeenCalledWith(run.id);
    expect(mocks.writeRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: "cancelled" }),
    );
    expect(mocks.cancelRunScope.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.writeRun.mock.invocationCallOrder[0],
    );
  });

  it("rejects duplicate TikTok agents before paid work starts", async () => {
    const tiktokAgent = makeTikTokAgent();

    const response = await POST(
      request({
        action: "start",
        runId: run.id,
        payload: {
          run: {
            ...run,
            agents: [tiktokAgent, { ...tiktokAgent, id: "tiktok-2" }],
          },
        },
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.writeRun).not.toHaveBeenCalled();
    expect(mocks.startRunCancellationScope).not.toHaveBeenCalled();
  });

  it("accepts the persisted draft created by plan generation", async () => {
    mocks.readRun.mockResolvedValueOnce({ ...run, status: "draft" });

    const response = await POST(
      request({ action: "start", runId: run.id, payload: { run } }),
    );

    expect(response.status).toBe(200);
    expect(mocks.writeRun).toHaveBeenCalledWith(
      expect.objectContaining({ status: "running" }),
    );
  });

  it("serializes start before cancel so cancellation remains the final state", async () => {
    const state = installSerializedRunState({ ...run, status: "draft" });
    const directStartWriteEntered = deferred<"direct-write">();
    const releaseDirectStartWrite = deferred();
    mocks.writeRun.mockImplementation(async (next: ResearchRun) => {
      if (next.status === "running") {
        directStartWriteEntered.resolve("direct-write");
        await releaseDirectStartWrite.promise;
      }
      state.setPersisted(next);
    });

    const startResponsePromise = POST(
      request({ action: "start", runId: run.id, payload: { run } }),
    );
    const firstStartEvent = await Promise.race([
      directStartWriteEntered.promise,
      startResponsePromise.then(() => "atomic-commit" as const),
    ]);

    const cancelResponse = await POST(
      request({ action: "cancel", runId: run.id }),
    );
    if (firstStartEvent === "direct-write") {
      releaseDirectStartWrite.resolve();
    }
    const startResponse = await startResponsePromise;

    expect(startResponse.status).toBe(200);
    expect(cancelResponse.status).toBe(200);
    expect(state.getPersisted().status).toBe("cancelled");
  });

  it("rejects a queued start after cancel commits first", async () => {
    const state = installSerializedRunState({ ...run, status: "draft" });
    const cancelMutationEntered = deferred();
    const releaseCancelMutation = deferred();
    const directStartWriteEntered = deferred();
    let mutationCount = 0;
    let mutationTail = Promise.resolve();

    mocks.writeRun.mockImplementation(async (next: ResearchRun) => {
      state.setPersisted(next);
      if (next.status === "running") directStartWriteEntered.resolve();
    });
    mocks.readRun.mockImplementation(async () => state.getPersisted());
    mocks.mutateRun.mockImplementation(
      (
        runId: string,
        mutate: (
          current: ResearchRun | null,
        ) => ResearchRun | undefined | Promise<ResearchRun | undefined>,
      ) => {
        const operation = mutationTail.then(async () => {
          mutationCount += 1;
          if (mutationCount === 1) {
            cancelMutationEntered.resolve();
            await releaseCancelMutation.promise;
          }
          const current =
            state.getPersisted().id === runId ? state.getPersisted() : null;
          const next = await mutate(current);
          if (next !== undefined) state.setPersisted(next);
          return {
            run: next ?? current,
            written: next !== undefined,
          };
        });
        mutationTail = operation.then(
          () => undefined,
          () => undefined,
        );
        return operation;
      },
    );

    const cancelResponsePromise = POST(
      request({ action: "cancel", runId: run.id }),
    );
    await cancelMutationEntered.promise;
    const startResponsePromise = POST(
      request({ action: "start", runId: run.id, payload: { run } }),
    );
    await Promise.race([
      directStartWriteEntered.promise,
      new Promise<void>((resolve) => setTimeout(resolve, 0)),
    ]);
    releaseCancelMutation.resolve();

    const [cancelResponse, startResponse] = await Promise.all([
      cancelResponsePromise,
      startResponsePromise,
    ]);

    expect(cancelResponse.status).toBe(200);
    expect(startResponse.status).toBe(409);
    expect(state.getPersisted().status).toBe("cancelled");
    expect(mocks.runPlan).not.toHaveBeenCalled();
  });

  it.each([
    {
      action: "rerun-agent",
      body: {
        action: "rerun-agent",
        runId: run.id,
        agentId: agent.id,
      },
    },
    {
      action: "add-agent",
      body: {
        action: "add-agent",
        runId: run.id,
        agent: { ...agent, id: "agent-2" },
      },
    },
  ])(
    "serializes $action before cancel so cancellation remains observable",
    async ({ body }) => {
      const state = installSerializedRunState({
        ...run,
        status: "done",
        agents: [{ ...agent, status: "done" }],
      });
      const directTransitionWriteEntered = deferred<"direct-write">();
      const releaseDirectTransitionWrite = deferred();
      const controller = new AbortController();
      mocks.startRunCancellationScope.mockReturnValue(controller.signal);
      mocks.cancelRunScope.mockImplementation(() => {
        controller.abort();
        return true;
      });
      mocks.writeRun.mockImplementation(async (next: ResearchRun) => {
        if (next.status === "running") {
          directTransitionWriteEntered.resolve("direct-write");
          await releaseDirectTransitionWrite.promise;
        }
        state.setPersisted(next);
      });

      const transitionResponsePromise = POST(request(body));
      const firstTransitionEvent = await Promise.race([
        directTransitionWriteEntered.promise,
        transitionResponsePromise.then(() => "atomic-commit" as const),
      ]);

      const cancelResponse = await POST(
        request({ action: "cancel", runId: run.id }),
      );
      if (firstTransitionEvent === "direct-write") {
        releaseDirectTransitionWrite.resolve();
      }
      const transitionResponse = await transitionResponsePromise;

      expect(transitionResponse.status).toBe(200);
      expect(cancelResponse.status).toBe(200);
      expect(state.getPersisted().status).toBe("cancelled");
      expect(controller.signal.aborted).toBe(true);
    },
  );

  it.each([
    {
      action: "rerun-agent",
      body: {
        action: "rerun-agent",
        runId: run.id,
        agentId: agent.id,
      },
    },
    {
      action: "add-agent",
      body: {
        action: "add-agent",
        runId: run.id,
        agent: { ...agent, id: "agent-2" },
      },
    },
  ])(
    "does not start $action while a terminal cancel response is still in flight",
    async ({ body }) => {
      const state = installSerializedRunState({
        ...run,
        status: "done",
        agents: [{ ...agent, status: "done" }],
      });
      const cancelDecisionMade = deferred();
      const releaseCancelResponse = deferred();
      let mutationCount = 0;
      mocks.mutateRun.mockImplementation(
        async (
          runId: string,
          mutate: (
            current: ResearchRun | null,
          ) => ResearchRun | undefined | Promise<ResearchRun | undefined>,
        ) => {
          mutationCount += 1;
          const current =
            state.getPersisted().id === runId ? state.getPersisted() : null;
          const next = await mutate(current);
          if (mutationCount === 1) {
            cancelDecisionMade.resolve();
            await releaseCancelResponse.promise;
          }
          if (next !== undefined) state.setPersisted(next);
          return {
            run: next ?? current,
            written: next !== undefined,
          };
        },
      );

      const cancelResponsePromise = POST(
        request({ action: "cancel", runId: run.id }),
      );
      await cancelDecisionMade.promise;
      const transitionResponse = await POST(request(body));
      releaseCancelResponse.resolve();
      const cancelResponse = await cancelResponsePromise;

      expect(cancelResponse.status).toBe(409);
      expect(transitionResponse.status).toBe(409);
      expect(state.getPersisted().status).toBe("done");
      expect(mocks.runSingleAgent).not.toHaveBeenCalled();
    },
  );

  it("rejects repeated starts for an active or persisted run", async () => {
    mocks.hasActiveRunCancellationScope.mockReturnValueOnce(true);
    const activeResponse = await POST(
      request({ action: "start", runId: run.id, payload: { run } }),
    );
    expect(activeResponse.status).toBe(409);

    mocks.hasActiveRunCancellationScope.mockReturnValue(false);
    mocks.readRun.mockResolvedValueOnce({ ...run, status: "running" });
    const persistedResponse = await POST(
      request({ action: "start", runId: run.id, payload: { run } }),
    );
    expect(persistedResponse.status).toBe(409);
    expect(mocks.writeRun).not.toHaveBeenCalled();
  });

  it("rejects adding TikTok to quick mode or to a run that already has it", async () => {
    mocks.readRun.mockResolvedValueOnce({ ...run, mode: "quick", status: "done" });
    const quickResponse = await POST(
      request({
        action: "add-agent",
        runId: run.id,
        agent: makeTikTokAgent(),
      }),
    );
    expect(quickResponse.status).toBe(400);

    mocks.readRun.mockResolvedValueOnce({
      ...run,
      status: "done",
      agents: [makeTikTokAgent()],
    });
    const duplicateResponse = await POST(
      request({
        action: "add-agent",
        runId: run.id,
        agent: makeTikTokAgent("tiktok-2"),
      }),
    );
    expect(duplicateResponse.status).toBe(400);
    expect(mocks.runSingleAgent).not.toHaveBeenCalled();
  });

  it("keeps terminal and pre-run state transitions consistent", async () => {
    mocks.readRun.mockResolvedValueOnce({ ...run, status: "partial" });
    const cancelResponse = await POST(
      request({ action: "cancel", runId: run.id }),
    );
    expect(cancelResponse.status).toBe(409);

    mocks.readRun.mockResolvedValueOnce({ ...run, status: "draft" });
    const rerunResponse = await POST(
      request({
        action: "rerun-agent",
        runId: run.id,
        agentId: agent.id,
      }),
    );
    expect(rerunResponse.status).toBe(409);

    mocks.readRun.mockResolvedValueOnce({ ...run, status: "draft" });
    const addResponse = await POST(
      request({
        action: "add-agent",
        runId: run.id,
        agent: { ...agent, id: "agent-2" },
      }),
    );
    expect(addResponse.status).toBe(409);
    expect(mocks.writeRun).not.toHaveBeenCalled();
  });
});
