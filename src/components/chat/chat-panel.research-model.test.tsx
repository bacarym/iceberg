import type { DiscoveryState, ResearchRun } from "@/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const storeState = vi.hoisted(() => {
  const project = {
    id: "project-1",
    name: "Wallet research",
    modelId: "gemini-3.5-flash",
    currentPhase: "research",
    discovery: undefined as DiscoveryState | undefined,
    researchRuns: [] as ResearchRun[],
    messages: [],
  };

  return {
    project,
    getCurrentProject: vi.fn(() => project),
    setDiscoveryForProject: vi.fn((_id: string, state: DiscoveryState) => { project.discovery = state; }),
    setProjectModel: vi.fn((modelId: string) => {
      project.modelId = modelId;
    }),
    topic: "wallet complaints",
    updateDocumentByTitle: vi.fn(),
    getResearchReport: vi.fn(() => undefined),
    setResearchReport: vi.fn(),
    createResearchRun: vi.fn(),
    updateResearchRun: vi.fn(),
    getLatestRun: vi.fn(() => null),
    getSolutionState: vi.fn(() => undefined),
    setBrief: vi.fn(),
    getBrief: vi.fn(() => undefined),
    clearBrief: vi.fn(),
    setBacklog: vi.fn(),
    getBacklog: vi.fn(() => undefined),
    updateStory: vi.fn(),
    splitStory: vi.fn(),
    deleteStory: vi.fn(),
    clearBacklog: vi.fn(),
    addMessage: vi.fn(),
    isDocumentPanelCollapsed: false,
    toggleDocumentPanel: vi.fn(),
    openDocumentSection: vi.fn(),
    chatErrorsByProject: {},
    clearChatError: vi.fn(),
    prepareChatRetry: vi.fn(),
    retryWelcomeMessage: vi.fn(),
  };
});

vi.mock("@/store/project-store", () => {
  const useProjectStore = Object.assign(
    () => storeState,
    { getState: () => storeState },
  );
  return { useProjectStore };
});
vi.mock("./chat-message", () => ({
  ChatMessage: () => null,
  TypingIndicator: () => null,
}));
vi.mock("./chat-input", () => ({
  ChatInput: ({
    modelId,
    onModelChange,
    isLoading,
    onSend,
  }: {
    modelId: string;
    onModelChange: (modelId: string) => void;
    isLoading?: boolean;
    onSend: (content: string) => void;
  }) => (
    <div>
      <span data-testid="chat-input-model">{modelId}</span>
      <button type="button" disabled={isLoading} onClick={() => onSend("Actually use only YouTube and focus on France")}>
        Revise request
      </button>
      <button
        type="button"
        disabled={isLoading}
        onClick={() => onModelChange("gpt-5.6-luna")}
      >
        Change composer model
      </button>
    </div>
  ),
}));
vi.mock("./research-plan-editor", () => ({
  ResearchPlanEditor: ({
    run,
    onStart,
  }: {
    run: { modelId?: string };
    onStart: (run: { modelId?: string }) => void;
  }) => (
    <div>
      <span>Plan editor</span>
      <span data-testid="draft-run-model">{run.modelId}</span>
      <button type="button" onClick={() => onStart(run)}>
        Start mocked run
      </button>
    </div>
  ),
}));
vi.mock("./research-running", () => ({
  ResearchRunning: ({
    onFailed,
    onPollingError,
  }: {
    onFailed: (run: unknown) => void;
    onPollingError: (message: string) => void;
  }) => (
    <div>
    <button type="button" onClick={() => onPollingError("Polling failed")}>Recover polling</button>
    <button
      type="button"
      onClick={() =>
        onFailed({
          id: "run-failed",
          projectId: "project-1",
          topic: "wallet complaints",
          mode: "deep",
          modelId: "gpt-5.6-luna",
          status: "failed",
          agents: [],
          estimatedCostUsd: 0,
          createdAt: "2026-08-21T12:00:00.000Z",
          completedAt: "2026-08-21T12:01:00.000Z",
          error: "synthesis failed: provider unavailable",
          report: {
            report: "# Stale report",
            title: "Stale report",
            agents: [],
            insights: [],
            topProblems: [],
            stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
            completedAt: "2026-08-21T12:00:30.000Z",
          },
        })
      }
    >
      Simulate failed run
    </button>
    </div>
  ),
}));
vi.mock("./research-summary", () => ({
  ResearchSummary: () => null,
}));
vi.mock("./solution-progress", () => ({
  SolutionProgress: () => null,
}));
vi.mock("./solution-finale", () => ({
  SolutionFinale: () => null,
}));
vi.mock("./brief-preview", () => ({
  BriefPreview: () => null,
}));
vi.mock("./scoping-wizard", () => ({
  ScopingWizard: () => null,
}));

import { ChatPanel } from "./chat-panel";

describe("<ChatPanel> research model planning", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    storeState.project.modelId = "gemini-3.5-flash";
    storeState.project.researchRuns = [];
    storeState.project.discovery = { stage: "ready", brief: "wallet complaints", recommendedSources: [], selectedSources: ["apify-reddit"], allowWebFallback: false };
    storeState.setDiscoveryForProject.mockClear();
    storeState.setProjectModel.mockClear();
    storeState.setResearchReport.mockClear();
    storeState.updateDocumentByTitle.mockClear();
    storeState.updateResearchRun.mockClear();
    fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        run: {
          id: "run-1",
          projectId: "project-1",
          topic: "wallet complaints",
          mode: "deep",
          modelId: "gpt-5.6-luna",
          status: "draft",
          agents: [],
          estimatedCostUsd: 0,
          createdAt: "2026-08-21T12:00:00.000Z",
        },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("requires an explicit source selection before preparing a plan for the current brief", async () => {
    storeState.project.discovery = {
      stage: "choosing_sources", brief: "Five simple US apps for freelancers",
      recommendedSources: ["apify-reddit"], selectedSources: [], allowWebFallback: false,
    };
    render(<ChatPanel messages={[]} onSendMessage={vi.fn()} currentPhase="research" />);
    expect(await screen.findByRole("group", { name: "Where should we search?" })).toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: /Reddit/ }));
    expect(screen.getByRole("button", { name: "Prepare research plan" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /YouTube/ }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare research plan" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.topic).toBe("Five simple US apps for freelancers");
    expect(body.allowedSources).toEqual(["apify-youtube"]);
    expect(body.allowWebFallback).toBe(false);
    expect(storeState.setDiscoveryForProject).toHaveBeenCalledWith("project-1", expect.objectContaining({ stage: "ready", selectedSources: ["apify-youtube"] }));
  });

  it("uses the current project model for the composer and a new research plan", async () => {
    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="research"
      />,
    );

    expect(screen.getByTestId("chat-input-model").textContent).toBe(
      "gemini-3.5-flash",
    );
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByText("Choose the analysis model")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Change composer model" }),
    );
    expect(storeState.setProjectModel).toHaveBeenCalledWith("gpt-5.6-luna");

    fireEvent.click(
      await screen.findByRole("button", { name: "Prepare research plan" }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(request.body as string);
    expect(body.modelId).toBe("gpt-5.6-luna");
  });

  it("updates discovery before revising an existing plan from chat", async () => {
    const onSend = vi.fn(async () => {
      storeState.project.discovery = {
        stage: "ready", brief: "Simple apps in France", recommendedSources: [],
        selectedSources: ["apify-youtube"], allowWebFallback: false,
      };
    });
    render(<ChatPanel messages={[]} onSendMessage={onSend} currentPhase="research" />);
    fireEvent.click(await screen.findByRole("button", { name: "Prepare research plan" }));
    await screen.findByText("Plan editor");
    fireEvent.click(screen.getByRole("button", { name: "Revise request" }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("Actually use only YouTube and focus on France", undefined));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const revision = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(revision.topic).toBe("Simple apps in France");
    expect(revision.allowedSources).toEqual(["apify-youtube"]);
  });

  it("discards a plan response after the user sends a correction", async () => {
    let finishPlan!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { finishPlan = resolve; }));
    const onSend = vi.fn();
    render(<ChatPanel messages={[]} onSendMessage={onSend} currentPhase="research" />);
    fireEvent.click(await screen.findByRole("button", { name: "Prepare research plan" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Revise request" }));
    await act(async () => { finishPlan(Response.json({ run: { id: "obsolete", agents: [] } })); });
    expect(screen.queryByText("Plan editor")).toBeNull();
    expect(onSend).toHaveBeenCalled();
  });

  it("refuses to launch a draft after its scope has changed", async () => {
    render(<ChatPanel messages={[]} onSendMessage={vi.fn()} currentPhase="research" />);
    fireEvent.click(await screen.findByRole("button", { name: "Prepare research plan" }));
    await screen.findByText("Plan editor");
    storeState.project.discovery = { ...storeState.project.discovery!, brief: "A different market" };
    fireEvent.click(screen.getByRole("button", { name: "Start mocked run" }));
    await screen.findByText("The request changed. Prepare a new plan before launching research.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not offer source confirmation while clarification is incomplete", () => {
    storeState.project.discovery = {
      stage: "clarifying", brief: "Apps", recommendedSources: [], selectedSources: [], allowWebFallback: false,
    };
    render(<ChatPanel messages={[]} onSendMessage={vi.fn()} currentPhase="research" />);
    expect(screen.queryByRole("button", { name: "Prepare research plan" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the persisted plan snapshot after the project model changes", async () => {
    fetchMock
      .mockReset()
      .mockImplementationOnce(() => {
        storeState.project.modelId = "gpt-5.6-luna";
        return Promise.resolve(
          Response.json({
            run: {
              id: "run-gemini",
              projectId: "project-1",
              topic: "wallet complaints",
              mode: "deep",
              modelId: "gemini-3.5-flash",
              status: "draft",
              agents: [],
              estimatedCostUsd: 0,
              createdAt: "2026-08-21T12:00:00.000Z",
            },
          }),
        );
      })
      .mockResolvedValueOnce(
        Response.json({ accepted: true, runId: "run-gemini" }),
      );

    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="research"
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Prepare research plan" }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const planRequest = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(planRequest.body as string).modelId).toBe(
      "gemini-3.5-flash",
    );
    expect(
      (await screen.findByTestId("draft-run-model")).textContent,
    ).toBe("gemini-3.5-flash");
    expect(storeState.project.modelId).toBe("gpt-5.6-luna");

    fireEvent.click(
      screen.getByRole("button", { name: "Start mocked run" }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const startRequest = fetchMock.mock.calls[1][1] as RequestInit;
    expect(JSON.parse(startRequest.body as string).payload.run.modelId).toBe(
      "gemini-3.5-flash",
    );
  });

  it.each([null, "corrupted-model"])(
    "blocks plan generation when the explicit project model is invalid: %j",
    async (modelId) => {
      storeState.project.modelId = modelId as never;

      render(
        <ChatPanel
          messages={[]}
          onSendMessage={vi.fn()}
          currentPhase="research"
        />,
      );

      fireEvent.click(
        await screen.findByRole("button", { name: "Prepare research plan" }),
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(
        await screen.findByText(
          "This project has an unsupported model. Select a valid model before planning research.",
        ),
      ).toBeDefined();
    },
  );

  it("surfaces a failed run without publishing its stale report", async () => {
    fetchMock
      .mockReset()
      .mockResolvedValueOnce(
        Response.json({
          run: {
            id: "run-failed",
            projectId: "project-1",
            topic: "wallet complaints",
            mode: "deep",
            modelId: "gpt-5.6-luna",
            status: "draft",
            agents: [],
            estimatedCostUsd: 0,
            createdAt: "2026-08-21T12:00:00.000Z",
          },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ accepted: true, runId: "run-failed" }),
      );

    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="research"
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Prepare research plan" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Start mocked run" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Simulate failed run" }),
    );

    expect(storeState.setResearchReport).not.toHaveBeenCalled();
    expect(storeState.updateDocumentByTitle).not.toHaveBeenCalled();
    expect(storeState.updateResearchRun).toHaveBeenCalledWith("run-failed", expect.objectContaining({ status: "failed" }));
    expect(
      await screen.findByText("synthesis failed: provider unavailable"),
    ).toBeDefined();
  });

  it("disables composer model changes while a message request is active", () => {
    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        isLoading
        currentPhase="research"
      />,
    );

    expect(
      (
        screen.getByRole("button", {
          name: "Change composer model",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("returns to source choice only after polling recovery confirms cancellation", async () => {
    render(<ChatPanel messages={[]} onSendMessage={vi.fn()} currentPhase="research" />);
    fireEvent.click(await screen.findByRole("button", { name: "Prepare research plan" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start mocked run" }));
    await screen.findByRole("button", { name: "Recover polling" });
    fetchMock.mockResolvedValueOnce(Response.json({ accepted: true, runId: "run-1" }));
    fireEvent.click(screen.getByRole("button", { name: "Recover polling" }));
    await screen.findByRole("button", { name: "Prepare research plan" });
    expect(storeState.updateResearchRun).toHaveBeenCalledWith("run-1", expect.objectContaining({ status: "cancelled" }));
  });

  it("resumes tracking a persisted active run when returning to a project", async () => {
    storeState.project.researchRuns = [{
      id: "run-active", projectId: "project-1", topic: "wallet complaints", mode: "deep",
      modelId: "gpt-5.6-luna", status: "running", agents: [], estimatedCostUsd: 0,
      createdAt: "2026-08-21T12:00:00.000Z",
    }];
    render(<ChatPanel messages={[]} onSendMessage={vi.fn()} currentPhase="research" />);
    await screen.findByRole("button", { name: "Recover polling" });
    expect(screen.queryByRole("button", { name: "Prepare research plan" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the active run when cancellation after a polling error is not confirmed", async () => {
    render(<ChatPanel messages={[]} onSendMessage={vi.fn()} currentPhase="research" />);
    fireEvent.click(await screen.findByRole("button", { name: "Prepare research plan" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start mocked run" }));
    await screen.findByRole("button", { name: "Recover polling" });
    fetchMock.mockResolvedValueOnce(Response.json({ error: "unavailable" }, { status: 500 }));
    fireEvent.click(screen.getByRole("button", { name: "Recover polling" }));
    await screen.findByText("Cancellation could not be confirmed. Retry before preparing another research plan.");
    expect(screen.getByRole("button", { name: "Recover polling" })).toBeDefined();
    expect(screen.queryByRole("button", { name: "Prepare research plan" })).toBeNull();
    expect(storeState.updateResearchRun).not.toHaveBeenCalled();
  });

  it("reads the actual terminal state if a run finishes before cancellation", async () => {
    render(<ChatPanel messages={[]} onSendMessage={vi.fn()} currentPhase="research" />);
    fireEvent.click(await screen.findByRole("button", { name: "Prepare research plan" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start mocked run" }));
    await screen.findByRole("button", { name: "Recover polling" });
    fetchMock
      .mockResolvedValueOnce(Response.json({ error: "Already terminal" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({
        id: "run-1", projectId: "project-1", topic: "wallet complaints", mode: "deep",
        modelId: "gpt-5.6-luna", status: "failed", agents: [], estimatedCostUsd: 0,
        createdAt: "2026-08-21T12:00:00.000Z", error: "Provider unavailable",
      }));
    fireEvent.click(screen.getByRole("button", { name: "Recover polling" }));
    await screen.findByText("Provider unavailable");
    expect(storeState.updateResearchRun).toHaveBeenCalledWith("run-1", expect.objectContaining({ status: "failed" }));
  });
});
