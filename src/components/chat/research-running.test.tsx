import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import type { ResearchRun } from "@/types";
import { ResearchRunning } from "./research-running";

const run: ResearchRun = {
  id: "run-1",
  projectId: "project-1",
  topic: "wallet problems",
  mode: "deep",
  modelId: "gpt-5.6-luna",
  status: "running",
  agents: [],
  estimatedCostUsd: 0.1,
  createdAt: "2026-08-21T12:00:00.000Z",
  startedAt: "2026-08-21T12:00:01.000Z",
};

const completedAgent = {
  id: "agent-1",
  agentDefId: "generic-web",
  name: "Web",
  emoji: "🌐",
  sourceId: "tavily",
  query: "wallet problems",
  focus: "complaints",
  status: "done",
  result: {
    itemsCount: 1,
    durationMs: 100,
    costEstimateUsd: 0.01,
    items: [
      {
        title: "Complaint",
        url: "https://example.com/complaint",
        content: "Recovery is confusing.",
        domain: "example.com",
        sourceId: "tavily",
      },
    ],
    warnings: [],
  },
  addedAt: "2026-08-21T12:00:00.000Z",
};

const completedReport = {
  report: "# Wallet report",
  title: "Wallet report",
  agents: [
    {
      name: "Web",
      emoji: "🌐",
      sourceId: "tavily",
      sourcesCount: 1,
    },
  ],
  insights: ["Recovery guidance is unclear."],
  topProblems: [
    {
      problem: "Recovery is confusing",
      intensity: 8,
      mentions: 10,
      evidence: "Repeated complaints.",
    },
  ],
  stats: {
    totalSources: 1,
    totalTimeMs: 100,
    agentCount: 1,
  },
  completedAt: "2026-08-21T12:01:00.000Z",
};

async function flushPolling() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe("<ResearchRunning> polling failures", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let onPollingError: Mock<(message: string) => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn();
    onPollingError = vi.fn<(message: string) => void>();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function renderRunning() {
    render(
      <ResearchRunning
        runId={run.id}
        initialRun={run}
        onComplete={vi.fn()}
        onFailed={vi.fn()}
        onCancel={vi.fn().mockResolvedValue(undefined)}
        onPollingError={onPollingError}
      />,
    );
  }

  it("stops polling and offers recovery after a non-OK response", async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        { error: "raw persisted file content" },
        { status: 500 },
      ),
    );

    renderRunning();
    await flushPolling();

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(
      "We couldn't read this research run.",
    );
    expect(alert.textContent).not.toContain("raw persisted file content");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(
      screen.getByRole("button", { name: "Return to planning" }),
    );
    expect(onPollingError).toHaveBeenCalledWith(
      "We couldn't read this research run. Return to planning and try again.",
    );
  });

  it("stops polling when a successful response has a malformed run", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ ...run, status: "unknown-status" }),
    );

    renderRunning();
    await flushPolling();

    expect(screen.getByRole("alert").textContent).toContain(
      "We couldn't read this research run.",
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      name: "malformed agent result",
      payload: {
        ...run,
        agents: [
          {
            ...completedAgent,
            result: {
              ...completedAgent.result,
              warnings: ["ok", 42],
            },
          },
        ],
      },
    },
    {
      name: "malformed terminal report",
      payload: {
        ...run,
        status: "done",
        agents: [completedAgent],
        report: {
          ...completedReport,
          topProblems: [
            {
              ...completedReport.topProblems[0],
              intensity: "high",
            },
          ],
        },
      },
    },
  ])(
    "does not deliver a $name to terminal callbacks",
    async ({ payload }) => {
      const onComplete = vi.fn();
      const onFailed = vi.fn();
      fetchMock.mockResolvedValue(Response.json(payload));

      render(
        <ResearchRunning
          runId={run.id}
          initialRun={run}
          onComplete={onComplete}
          onFailed={onFailed}
          onCancel={vi.fn().mockResolvedValue(undefined)}
          onPollingError={onPollingError}
        />,
      );
      await flushPolling();

      expect(screen.getByRole("alert").textContent).toContain(
        "We couldn't read this research run.",
      );
      expect(onComplete).not.toHaveBeenCalled();
      expect(onFailed).not.toHaveBeenCalled();
    },
  );
});
