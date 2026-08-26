import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const storeState = vi.hoisted(() => {
  const project = {
    id: "project-1",
    name: "Wallet research",
    modelId: "gemini-3.5-flash",
    currentPhase: "research",
    messages: [],
  };

  return {
    project,
    getCurrentProject: vi.fn(() => project),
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
  }: {
    modelId: string;
    onModelChange: (modelId: string) => void;
    isLoading?: boolean;
  }) => (
    <div>
      <span data-testid="chat-input-model">{modelId}</span>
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
  }: {
    onFailed: (run: unknown) => void;
  }) => (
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
    storeState.setProjectModel.mockClear();
    storeState.setResearchReport.mockClear();
    storeState.updateDocumentByTitle.mockClear();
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
      await screen.findByRole("button", { name: "Plan research" }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(request.body as string);
    expect(body.modelId).toBe("gpt-5.6-luna");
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
      await screen.findByRole("button", { name: "Plan research" }),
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
        await screen.findByRole("button", { name: "Plan research" }),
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
      await screen.findByRole("button", { name: "Plan research" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Start mocked run" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Simulate failed run" }),
    );

    expect(storeState.setResearchReport).not.toHaveBeenCalled();
    expect(storeState.updateDocumentByTitle).not.toHaveBeenCalled();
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
});
