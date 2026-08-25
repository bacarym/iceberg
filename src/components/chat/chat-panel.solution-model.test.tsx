import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const storeState = vi.hoisted(() => {
  const productSpec = {
    strategy: {
      customer: "Creators",
      problem: "Repurposing takes too long",
      businessModel: "SaaS",
      successMetric: "Hours saved",
    },
    userExperience: {
      trigger: "After upload",
      format: "Web app",
      tracking: "Account-based",
    },
    coreMechanics: {
      flow: "Upload then generate",
      logic: "Adapt to each channel",
      inputs: "Source video",
    },
    resultsAndTrust: {
      display: "Preview grid",
      trustElements: "Editable drafts",
      alternatives: "Regenerate",
      cta: "Export",
    },
    measurement: {
      keyMetrics: "Hours saved",
      attribution: "Usage analytics",
      roiProof: "Before/after comparison",
    },
  };
  const backlog = {
    id: "backlog-1",
    projectId: "project-1",
    generatedAt: "2026-08-21T12:00:00.000Z",
    stories: [
      {
        id: "story-1",
        title: "As a creator, I want drafts, so that I save time",
        priority: "P0",
        acceptanceCriteria: [
          { id: "ac-1", given: "a video", when: "uploaded", then: "drafts" },
        ],
      },
    ],
  };
  const project = {
    id: "project-1",
    name: "Creator workflows",
    modelId: "gemini-3.5-flash",
    currentPhase: "solution",
    messages: [],
    productSpec: productSpec as typeof productSpec | undefined,
    solutionState: {
      currentLevel: 5,
      levels: [],
      isComplete: true,
    },
  };

  return {
    project,
    productSpec,
    backlog,
    getCurrentProject: vi.fn(() => project),
    topic: "creator workflows",
    updateDocumentByTitle: vi.fn(),
    getResearchReport: vi.fn(() => undefined),
    setResearchReport: vi.fn(),
    createResearchRun: vi.fn(),
    updateResearchRun: vi.fn(),
    getLatestRun: vi.fn(() => null),
    getSelectedProblem: vi.fn(() => undefined),
    getSolutionState: vi.fn(() => project.solutionState),
    setBrief: vi.fn(),
    setBriefForProject: vi.fn(),
    getBrief: vi.fn(() => undefined),
    clearBrief: vi.fn(),
    setBacklog: vi.fn(),
    setBacklogForProject: vi.fn(),
    getBacklog: vi.fn(() => backlog),
    updateStory: vi.fn(),
    splitStory: vi.fn(),
    deleteStory: vi.fn(),
    clearBacklog: vi.fn(),
    addMessage: vi.fn(),
    updateDocumentByTitleForProject: vi.fn(),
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
  ChatInput: () => null,
}));
vi.mock("./research-plan-editor", () => ({
  ResearchPlanEditor: () => null,
}));
vi.mock("./research-running", () => ({
  ResearchRunning: () => null,
}));
vi.mock("./research-summary", () => ({
  ResearchSummary: () => null,
}));
vi.mock("./solution-progress", () => ({
  SolutionProgress: () => null,
}));
vi.mock("./solution-finale", () => ({
  SolutionFinale: ({
    onGenerateBrief,
    onGenerateBacklog,
  }: {
    onGenerateBrief: () => void;
    onGenerateBacklog: () => void;
  }) => (
    <div>
      <button onClick={onGenerateBrief}>Generate test brief</button>
      <button onClick={onGenerateBacklog}>Generate test backlog</button>
    </div>
  ),
}));
vi.mock("./brief-preview", () => ({
  BriefPreview: () => null,
}));
vi.mock("./scoping-wizard", () => ({
  ScopingWizard: ({ modelId }: { modelId?: string }) => (
    <div data-testid="scoping-model">{modelId ?? "missing"}</div>
  ),
}));

import { ChatPanel } from "./chat-panel";

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe("<ChatPanel> Solution model forwarding", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    storeState.project.id = "project-1";
    storeState.project.modelId = "gemini-3.5-flash";
    storeState.project.productSpec = storeState.productSpec;
    storeState.setBrief.mockClear();
    storeState.setBriefForProject.mockClear();
    storeState.setBacklog.mockClear();
    storeState.setBacklogForProject.mockClear();
    storeState.updateDocumentByTitleForProject.mockClear();
    fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/solution/brief")) {
        return Promise.resolve(
          Response.json({
            brief: {
              id: "brief-1",
              projectId: "project-1",
              generatedAt: "2026-08-21T12:00:00.000Z",
              executiveSummary: "Summary",
              personas: [],
              problemEvidence: {
                problem: "Problem",
                intensity: 8,
                mentions: 42,
                sources: 5,
              },
              solutionOverview: "Overview",
              mvpFeatures: [],
              userFlows: [],
              techStack: {
                frontend: "Next.js",
                backend: "Next.js",
                database: "Postgres",
                hosting: "Vercel",
                thirdPartyApis: [],
                reasoning: "Simple",
              },
              markdown: "# Brief",
            },
          }),
        );
      }
      return Promise.resolve(Response.json({ backlog: storeState.backlog }));
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("forwards the current project model to brief, backlog, and ScopingWizard", async () => {
    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="solution"
      />,
    );

    expect(screen.getByTestId("scoping-model").textContent).toBe(
      "gemini-3.5-flash",
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Generate test brief" }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fireEvent.click(
      screen.getByRole("button", { name: "Generate test backlog" }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    for (const [, init] of fetchMock.mock.calls) {
      const body = JSON.parse((init as RequestInit).body as string) as {
        modelId?: string;
      };
      expect(body.modelId).toBe("gemini-3.5-flash");
    }
  });

  it.each([
    {
      action: "brief",
      buttonName: "Generate test brief",
      modelId: null,
    },
    {
      action: "brief",
      buttonName: "Generate test brief",
      modelId: "corrupted-model",
    },
    {
      action: "scoping",
      buttonName: "Generate test backlog",
      modelId: null,
    },
    {
      action: "scoping",
      buttonName: "Generate test backlog",
      modelId: "corrupted-model",
    },
  ])(
    "blocks $action fetch for an explicit invalid project model: $modelId",
    async ({ buttonName, modelId }) => {
      storeState.project.modelId = modelId as never;
      render(
        <ChatPanel
          messages={[]}
          onSendMessage={vi.fn()}
          currentPhase="solution"
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: buttonName }));

      expect(
        await screen.findByText(/unsupported.*model/i),
      ).toBeDefined();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("does not enable backlog refinement or fetch when product context is missing", async () => {
    storeState.project.productSpec = undefined;
    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="solution"
      />,
    );

    expect(screen.queryByTestId("scoping-model")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Generate test backlog" }),
    );
    await Promise.resolve();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("targets deferred brief and backlog results to the request project", async () => {
    const briefPending = deferred<Response>();
    const backlogPending = deferred<Response>();
    fetchMock
      .mockImplementationOnce(() => briefPending.promise)
      .mockImplementationOnce(() => backlogPending.promise);
    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="solution"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Generate test brief" }),
    );
    storeState.project.id = "project-2";
    briefPending.resolve(
      Response.json({
        brief: {
          id: "brief-deferred",
          projectId: "project-1",
          generatedAt: "2026-08-21T12:00:00.000Z",
          executiveSummary: "Deferred summary",
          personas: [],
          problemEvidence: {
            problem: "Problem",
            intensity: 8,
            mentions: 42,
            sources: 5,
          },
          solutionOverview: "Overview",
          mvpFeatures: [],
          userFlows: [],
          techStack: {
            frontend: "Next.js",
            backend: "Next.js",
            database: "Postgres",
            hosting: "Vercel",
            thirdPartyApis: [],
            reasoning: "Simple",
          },
          markdown: "# Deferred brief",
        },
      }),
    );
    await waitFor(() =>
      expect(storeState.setBriefForProject).toHaveBeenCalledWith(
        "project-1",
        expect.objectContaining({ projectId: "project-1" }),
      ),
    );
    expect(
      storeState.updateDocumentByTitleForProject,
    ).toHaveBeenCalledWith(
      "project-1",
      "Build Brief",
      expect.any(Array),
    );
    expect(storeState.setBrief).not.toHaveBeenCalled();

    storeState.project.id = "project-1";
    fireEvent.click(
      screen.getByRole("button", { name: "Generate test backlog" }),
    );
    storeState.project.id = "project-2";
    backlogPending.resolve(
      Response.json({
        backlog: { ...storeState.backlog, projectId: "project-1" },
      }),
    );
    await waitFor(() =>
      expect(storeState.setBacklogForProject).toHaveBeenCalledWith(
        "project-1",
        expect.objectContaining({ projectId: "project-1" }),
      ),
    );
    expect(storeState.setBacklog).not.toHaveBeenCalled();
  });
});
