import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Message, ProductSpec } from "@/types";
import { useProjectStore } from "@/store/project-store";

vi.mock("./chat-message", () => ({
  ChatMessage: ({ message }: { message: Message }) => (
    <div data-testid={`message-${message.role}`}>{message.content}</div>
  ),
  TypingIndicator: () => null,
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
      <button onClick={onGenerateBrief}>Generate isolated brief</button>
      <button onClick={onGenerateBacklog}>Generate isolated backlog</button>
    </div>
  ),
}));
vi.mock("./brief-preview", () => ({
  BriefPreview: () => null,
}));
vi.mock("./scoping-wizard", () => ({
  ScopingWizard: () => null,
}));

import { ChatPanel } from "./chat-panel";

const userMessage: Message = {
  id: "message-1",
  role: "user",
  content: "Help me validate creator workflows.",
  phase: "ideation",
  timestamp: new Date("2026-08-21T18:00:00.000Z"),
};

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function resetStore(
  chatError: string | null,
  messages: Message[] = [userMessage],
) {
  localStorage.clear();
  useProjectStore.setState({
    projects: [],
    currentProjectId: null,
    isLoading: false,
    loadingProjectIds: [],
    chatErrorsByProject: {},
    welcomeAttemptedProjectIds: [],
    welcomePendingProjectIds: [],
    isSidebarCollapsed: false,
    isDocumentPanelCollapsed: false,
    welcomeSent: false,
    topic: "",
    selectedProblem: null,
    userAgentCatalog: [],
  });
  const projectId = useProjectStore.getState().createProject("Creator tools");
  useProjectStore.setState((state) => ({
    projects: state.projects.map((project) =>
      project.id === projectId
        ? { ...project, messages }
        : project,
    ),
    chatErrorsByProject: chatError
      ? {
          [projectId]: {
            message: chatError,
            kind: "message",
            failedMessageId: messages.at(-1)?.id ?? null,
          },
        }
      : {},
  }));
}

function setWelcomeError() {
  resetStore(null, []);
  const projectId =
    useProjectStore.getState().getCurrentProject()?.id ?? "missing-project";
  useProjectStore.setState({
    welcomeSent: true,
    welcomeAttemptedProjectIds: [projectId],
    chatErrorsByProject: {
      [projectId]: {
        message: "I couldn't finish that answer. Retry to try again.",
        kind: "welcome",
        failedMessageId: null,
      },
    },
  });
}

function StoreConnectedChatPanel() {
  const state = useProjectStore();
  const project = state.getCurrentProject();
  return (
    <ChatPanel
      messages={project?.messages ?? []}
      onSendMessage={(content) => {
        void state.processUserMessage(content);
      }}
      isLoading={state.isLoading}
      currentPhase={project?.currentPhase ?? "ideation"}
    />
  );
}

describe("<ChatPanel> retryable chat error", () => {
  beforeEach(() => {
    resetStore("I couldn't finish that answer. Retry to try again.");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the transient error banner only while an error exists", () => {
    const { rerender } = render(
      <ChatPanel
        messages={[userMessage]}
        onSendMessage={vi.fn()}
        currentPhase="ideation"
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "I couldn't finish that answer. Retry to try again.",
    );

    useProjectStore.getState().clearChatError();
    rerender(
      <ChatPanel
        messages={[userMessage]}
        onSendMessage={vi.fn()}
        currentPhase="ideation"
      />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a transient error only on its originating project", () => {
    resetStore(null, []);
    const projectAId =
      useProjectStore.getState().getCurrentProject()?.id ?? "missing-a";
    const projectBId = useProjectStore
      .getState()
      .createProject("Second project");
    useProjectStore.setState({
      chatErrorsByProject: {
        [projectAId]: {
          message: "Project A failed.",
          kind: "message",
          failedMessageId: "message-a",
        },
      },
    });

    const { rerender } = render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="ideation"
      />,
    );
    expect(useProjectStore.getState().currentProjectId).toBe(projectBId);
    expect(screen.queryByRole("alert")).toBeNull();

    useProjectStore.getState().loadProject(projectAId);
    rerender(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="ideation"
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "Project A failed.",
    );
  });

  it("disables the model menu while the Solution welcome is pending", () => {
    resetStore(null, []);
    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="solution"
        solutionWelcomePending
      />,
    );

    expect(
      (
        screen.getByRole("button", {
          name: "Model · GPT-5.6 Luna Max",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it.each(["brief", "backlog"] as const)(
    "stores a deferred %s only on its request project after switching",
    async (artifact) => {
      resetStore(null, []);
      const projectAId =
        useProjectStore.getState().currentProjectId ?? "missing-a";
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
          tracking: "Account based",
        },
        coreMechanics: {
          flow: "Upload then generate",
          logic: "Adapt content",
          inputs: "Source video",
        },
        resultsAndTrust: {
          display: "Preview",
          trustElements: "Editable drafts",
          alternatives: "Regenerate",
          cta: "Export",
        },
        measurement: {
          keyMetrics: "Hours saved",
          attribution: "Usage",
          roiProof: "Before and after",
        },
      } as ProductSpec;
      useProjectStore.getState().setPhase("solution");
      useProjectStore.getState().setSolutionStateForProject(projectAId, {
        currentLevel: 5,
        levels: [],
        isComplete: true,
      });
      useProjectStore
        .getState()
        .setProductSpecForProject(projectAId, productSpec);
      const projectBId = useProjectStore
        .getState()
        .createProject("Project B");
      useProjectStore.getState().loadProject(projectAId);
      const pending = deferred<Response>();
      vi.stubGlobal("fetch", vi.fn(() => pending.promise));
      render(<StoreConnectedChatPanel />);

      fireEvent.click(
        screen.getByRole("button", {
          name:
            artifact === "brief"
              ? "Generate isolated brief"
              : "Generate isolated backlog",
        }),
      );
      useProjectStore.getState().loadProject(projectBId);
      pending.resolve(
        artifact === "brief"
          ? Response.json({
              brief: {
                id: "brief-a",
                projectId: projectAId,
                generatedAt: "2026-08-21T12:00:00.000Z",
                executiveSummary: "Summary A",
                personas: [],
                problemEvidence: {
                  problem: "Problem A",
                  intensity: 8,
                  mentions: 42,
                  sources: 5,
                },
                solutionOverview: "Overview A",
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
                markdown: "# Brief A",
              },
            })
          : Response.json({
              backlog: {
                id: "backlog-a",
                projectId: projectAId,
                generatedAt: "2026-08-21T12:00:00.000Z",
                stories: [],
              },
            }),
      );

      await waitFor(() => {
        const projectA = useProjectStore
          .getState()
          .projects.find((project) => project.id === projectAId);
        expect(
          artifact === "brief" ? projectA?.brief?.id : projectA?.backlog?.id,
        ).toBe(artifact === "brief" ? "brief-a" : "backlog-a");
      });
      const state = useProjectStore.getState();
      const projectA = state.projects.find(
        (project) => project.id === projectAId,
      );
      const projectB = state.projects.find(
        (project) => project.id === projectBId,
      );
      expect(state.currentProjectId).toBe(projectBId);
      expect(projectB?.brief).toBeUndefined();
      expect(projectB?.backlog).toBeUndefined();
      if (artifact === "brief") {
        expect(
          projectA?.document.sections.find(
            (section) => section.title === "Build Brief",
          )?.content,
        ).toEqual([
          expect.objectContaining({ value: "# Brief A" }),
        ]);
      }
    },
  );

  it("prepares and focuses the failed message without sending or retaining a duplicate", () => {
    const onSendMessage = vi.fn();
    render(
      <ChatPanel
        messages={[userMessage]}
        onSendMessage={onSendMessage}
        currentPhase="ideation"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(textarea.value).toBe(userMessage.content);
    expect(document.activeElement).toBe(textarea);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onSendMessage).not.toHaveBeenCalled();
    expect(
      useProjectStore.getState().getCurrentProject()?.messages,
    ).toEqual([]);
    expect(screen.queryByTestId("message-assistant")).toBeNull();
  });

  it("keeps one user copy through failure, Retry, and Submit", async () => {
    resetStore(null, []);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ error: "Provider unavailable" }, { status: 502 }),
      )
      .mockResolvedValueOnce(
        Response.json({
          message: "Retry succeeded.",
          documentUpdates: [],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<StoreConnectedChatPanel />);

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: userMessage.content },
    });
    fireEvent.keyDown(screen.getByRole("textbox"), {
      key: "Enter",
      shiftKey: false,
    });

    await screen.findByRole("alert");
    expect(
      useProjectStore
        .getState()
        .getCurrentProject()
        ?.messages.filter((message) => message.role === "user"),
    ).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      useProjectStore.getState().getCurrentProject()?.messages,
    ).toHaveLength(0);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(
      userMessage.content,
    );

    fireEvent.keyDown(screen.getByRole("textbox"), {
      key: "Enter",
      shiftKey: false,
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [, retryInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    const retryBody = JSON.parse(retryInit.body as string) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(
      retryBody.messages.filter(
        (message) =>
          message.role === "user" &&
          message.content === userMessage.content,
      ),
    ).toHaveLength(1);
    await waitFor(() =>
      expect(
        useProjectStore
          .getState()
          .getCurrentProject()
          ?.messages.filter(
            (message) =>
              message.role === "user" &&
              message.content === userMessage.content,
          ),
      ).toHaveLength(1),
    );
  });

  it("routes welcome Retry to exactly one welcome attempt without filling composer", async () => {
    setWelcomeError();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ message: "Welcome after retry." }),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(<StoreConnectedChatPanel />);

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
    expect(
      useProjectStore.getState().getCurrentProject()?.messages.map(
        (message) => message.content,
      ),
    ).toEqual(["Welcome after retry."]);
  });

  it("dismisses the banner without changing the composer or messages", () => {
    render(
      <ChatPanel
        messages={[userMessage]}
        onSendMessage={vi.fn()}
        currentPhase="ideation"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss error" }),
    );

    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("");
    expect(
      useProjectStore.getState().getCurrentProject()?.messages,
    ).toEqual([userMessage]);
  });

  it("dismisses a welcome error without retrying or restoring auto eligibility", async () => {
    setWelcomeError();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<StoreConnectedChatPanel />);

    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss error" }),
    );
    await useProjectStore.getState().sendWelcomeMessage();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(useProjectStore.getState().welcomeSent).toBe(true);
    expect(useProjectStore.getState().getChatErrorForProject()).toBeNull();
  });

  it("routes a page-owned Solution welcome error through the existing banner actions", () => {
    resetStore(null, []);
    const onRetrySolutionWelcome = vi.fn();
    const onDismissSolutionWelcome = vi.fn();
    render(
      <ChatPanel
        messages={[]}
        onSendMessage={vi.fn()}
        currentPhase="solution"
        solutionWelcomeError="We couldn't start the Solution phase."
        onRetrySolutionWelcome={onRetrySolutionWelcome}
        onDismissSolutionWelcome={onDismissSolutionWelcome}
      />,
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "We couldn't start the Solution phase.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss error" }));

    expect(onRetrySolutionWelcome).toHaveBeenCalledTimes(1);
    expect(onDismissSolutionWelcome).toHaveBeenCalledTimes(1);
    expect(useProjectStore.getState().getChatErrorForProject()).toBeNull();
  });
});
