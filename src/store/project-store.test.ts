import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  putChatImage,
  resetChatImageStoreForTests,
} from "@/lib/chat-images";
import { useProjectStore } from "./project-store";
import type {
  AgentDefinition,
  Backlog,
  Brief,
  ProductSpec,
  Project,
  SolutionState,
} from "@/types";

function resetStore() {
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
    openDocumentSectionTitle: null,
    welcomeSent: false,
    topic: "",
    selectedProblem: null,
    userAgentCatalog: [],
  });
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const mockBrief: Brief = {
  id: "brief_test",
  projectId: "proj_1",
  generatedAt: "2026-04-24T10:00:00.000Z",
  executiveSummary: "S",
  personas: [],
  problemEvidence: { problem: "P", intensity: 8, mentions: 42, sources: 7 },
  solutionOverview: "O",
  mvpFeatures: [],
  userFlows: [],
  techStack: { frontend: "", backend: "", database: "", hosting: "", thirdPartyApis: [], reasoning: "" },
  markdown: "# Brief\n",
};

describe("project-store — project model", () => {
  beforeEach(() => {
    resetStore();
  });

  it("defaults new projects to GPT-5.6 Luna Max", () => {
    const id = useProjectStore.getState().createProject("Default model");
    const project = useProjectStore
      .getState()
      .projects.find((candidate) => candidate.id === id);

    expect(project?.modelId).toBe("gpt-5.6-luna");
    expect(useProjectStore.getState().getProjectModel()).toBe("gpt-5.6-luna");
  });

  it("stores an explicitly selected model when creating a project", () => {
    const id = useProjectStore
      .getState()
      .createProject("Creator workflows", "gemini-3.5-flash");
    const project = useProjectStore
      .getState()
      .projects.find((candidate) => candidate.id === id);

    expect(project?.modelId).toBe("gemini-3.5-flash");
    expect(useProjectStore.getState().getProjectModel()).toBe(
      "gemini-3.5-flash",
    );
  });

  it("updates the current project model without changing other projects", () => {
    const firstId = useProjectStore
      .getState()
      .createProject("First", "gemini-3.5-flash");
    const secondId = useProjectStore
      .getState()
      .createProject("Second", "gemini-3.6-flash");

    useProjectStore.getState().setProjectModel("gpt-5.6-luna");

    const projects = useProjectStore.getState().projects;
    expect(projects.find((project) => project.id === firstId)?.modelId).toBe(
      "gemini-3.5-flash",
    );
    expect(projects.find((project) => project.id === secondId)?.modelId).toBe(
      "gpt-5.6-luna",
    );
    expect(useProjectStore.getState().getProjectModel()).toBe("gpt-5.6-luna");
  });

  it("resolves a legacy missing model to Luna without mutating the project", () => {
    const id = useProjectStore.getState().createProject("Legacy");
    useProjectStore.setState((state) => ({
      projects: state.projects.map((project) => {
        if (project.id !== id) return project;
        const { modelId, ...legacyProject } = project;
        void modelId;
        return legacyProject;
      }),
    }));

    expect(useProjectStore.getState().getProjectModel()).toBe("gpt-5.6-luna");
    expect(
      "modelId" in useProjectStore.getState().projects[0],
    ).toBe(false);
  });

  it.each([null, "corrupted-model"])(
    "rejects an explicit invalid model when creating a project: %j",
    (modelId) => {
      expect(() =>
        useProjectStore
          .getState()
          .createProject("Invalid model", modelId as never),
      ).toThrow("Unsupported app model");
      expect(useProjectStore.getState().projects).toEqual([]);
    },
  );
});

describe("project-store — import project", () => {
  beforeEach(() => {
    resetStore();
  });

  it("inserts an exported project and selects it", () => {
    const incoming = {
      id: "msokd6nnagm",
      name: "Friendship breakup app",
      currentPhase: "solution" as const,
      phases: {
        ideation: "completed" as const,
        research: "completed" as const,
        solution: "current" as const,
      },
      document: {
        id: "doc_1",
        projectName: "Friendship breakup app",
        createdAt: "2026-04-01T10:00:00.000Z",
        updatedAt: "2026-08-25T10:00:00.000Z",
        sections: [],
      },
      messages: [
        {
          id: "m1",
          role: "user" as const,
          content: "hello",
          timestamp: "2026-08-25T10:00:00.000Z",
          phase: "ideation" as const,
        },
      ],
      createdAt: "2026-04-01T10:00:00.000Z",
      updatedAt: "2026-08-25T10:00:00.000Z",
    };

    const id = useProjectStore.getState().importProject(
      incoming as unknown as Project,
    );
    const project = useProjectStore.getState().projects[0];

    expect(id).toBe("msokd6nnagm");
    expect(useProjectStore.getState().currentProjectId).toBe("msokd6nnagm");
    expect(project.name).toBe("Friendship breakup app");
    expect(project.createdAt).toBeInstanceOf(Date);
    expect(project.messages[0].timestamp).toBeInstanceOf(Date);
    expect(useProjectStore.getState().welcomeAttemptedProjectIds).toContain(
      "msokd6nnagm",
    );
  });

  it("replaces an existing project with the same id", () => {
    useProjectStore.getState().importProject({
      id: "msokd6nnagm",
      name: "Old name",
      currentPhase: "ideation",
      phases: {
        ideation: "current",
        research: "locked",
        solution: "locked",
      },
      document: {
        id: "doc_1",
        projectName: "Old name",
        createdAt: new Date("2026-04-01T10:00:00.000Z"),
        updatedAt: new Date("2026-04-01T10:00:00.000Z"),
        sections: [],
      },
      messages: [],
      createdAt: new Date("2026-04-01T10:00:00.000Z"),
      updatedAt: new Date("2026-04-01T10:00:00.000Z"),
    });

    useProjectStore.getState().importProject({
      id: "msokd6nnagm",
      name: "Friendship breakup app",
      currentPhase: "solution",
      phases: {
        ideation: "completed",
        research: "completed",
        solution: "current",
      },
      document: {
        id: "doc_1",
        projectName: "Friendship breakup app",
        createdAt: new Date("2026-04-01T10:00:00.000Z"),
        updatedAt: new Date("2026-08-25T10:00:00.000Z"),
        sections: [],
      },
      messages: [],
      createdAt: new Date("2026-04-01T10:00:00.000Z"),
      updatedAt: new Date("2026-08-25T10:00:00.000Z"),
    });

    expect(useProjectStore.getState().projects).toHaveLength(1);
    expect(useProjectStore.getState().projects[0].name).toBe(
      "Friendship breakup app",
    );
  });
});

describe("project-store — model request forwarding", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const originalFetch = globalThis.fetch;

  function requestBody(callIndex = 0): Record<string, unknown> {
    const [, init] = fetchMock.mock.calls[callIndex] as [string, RequestInit];
    return JSON.parse(init.body as string) as Record<string, unknown>;
  }

  beforeEach(() => {
    resetStore();
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetChatImageStoreForTests();
    vi.restoreAllMocks();
  });

  it("forwards the selected project model to the welcome chat request", async () => {
    useProjectStore
      .getState()
      .createProject("Creator workflows", "gemini-3.5-flash");
    fetchMock.mockResolvedValueOnce(
      Response.json({ message: "Welcome to discovery." }),
    );

    await useProjectStore.getState().sendWelcomeMessage();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/chat");
    expect(requestBody()).toMatchObject({
      modelId: "gemini-3.5-flash",
      messages: [],
    });
    expect(useProjectStore.getState().isLoading).toBe(false);
  });

  it("marks a failed welcome as attempted without adding an assistant message", async () => {
    useProjectStore.getState().createProject("Creator workflows");
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: "Provider unavailable" }, { status: 502 }),
    );

    await useProjectStore.getState().sendWelcomeMessage();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useProjectStore.getState().welcomeSent).toBe(true);
    expect(
      useProjectStore.getState().getChatErrorForProject()?.kind,
    ).toBe("welcome");
    expect(
      useProjectStore.getState().getCurrentProject()?.messages,
    ).toHaveLength(0);
  });

  it("does not automatically retry welcome after a failed attempt", async () => {
    useProjectStore.getState().createProject("Creator workflows");
    fetchMock.mockResolvedValue(
      Response.json({ error: "Provider unavailable" }, { status: 502 }),
    );

    await useProjectStore.getState().sendWelcomeMessage();
    await useProjectStore.getState().sendWelcomeMessage();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useProjectStore.getState().welcomeSent).toBe(true);
    expect(
      useProjectStore.getState().getChatErrorForProject()?.kind,
    ).toBe("welcome");
  });

  it("does not append a discovery welcome after messages exist, even if welcome flags reset", async () => {
    const projectId = useProjectStore
      .getState()
      .createProject("Creator workflows");
    useProjectStore
      .getState()
      .addMessageToProject(projectId, "user", "Give me functional screens.");
    useProjectStore.setState({
      welcomeSent: false,
      welcomeAttemptedProjectIds: [],
    });

    await useProjectStore.getState().sendWelcomeMessage();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      useProjectStore.getState().getCurrentProject()?.messages.map(
        (message) => message.content,
      ),
    ).toEqual(["Give me functional screens."]);
  });

  it("does not send a discovery welcome after leaving ideation", async () => {
    useProjectStore.getState().createProject("Creator workflows");
    useProjectStore.getState().setPhase("solution");
    useProjectStore.setState({
      welcomeSent: false,
      welcomeAttemptedProjectIds: [],
    });

    await useProjectStore.getState().sendWelcomeMessage();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      useProjectStore.getState().getCurrentProject()?.messages,
    ).toEqual([]);
  });

  it("drops an in-flight discovery welcome after the project already has messages", async () => {
    const projectId = useProjectStore
      .getState()
      .createProject("Creator workflows");
    const pending = deferred<Response>();
    fetchMock.mockImplementationOnce(() => pending.promise);

    const request = useProjectStore.getState().sendWelcomeMessage();
    useProjectStore.getState().setPhase("solution");
    useProjectStore
      .getState()
      .addMessageToProject(projectId, "user", "Give me functional screens.");
    pending.resolve(
      Response.json({
        message:
          "I'll help you discover an idea that shows enough potential to pursue further.",
      }),
    );
    await request;

    expect(
      useProjectStore.getState().getCurrentProject()?.messages.map(
        (message) => message.content,
      ),
    ).toEqual(["Give me functional screens."]);
  });

  it("persists welcome attempts so a store reload cannot re-welcome", async () => {
    const projectId = useProjectStore
      .getState()
      .createProject("Creator workflows");
    fetchMock.mockResolvedValueOnce(
      Response.json({ message: "Welcome to discovery." }),
    );

    await useProjectStore.getState().sendWelcomeMessage();

    const persisted = JSON.parse(
      localStorage.getItem("iceberg-storage") ?? "{}",
    ) as { state?: { welcomeAttemptedProjectIds?: string[] } };
    expect(persisted.state?.welcomeAttemptedProjectIds).toContain(projectId);
  });

  it("performs exactly one additional explicit welcome retry", async () => {
    useProjectStore.getState().createProject("Creator workflows");
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ error: "Provider unavailable" }, { status: 502 }),
      )
      .mockResolvedValueOnce(
        Response.json({ message: "Welcome after retry." }),
      );

    await useProjectStore.getState().sendWelcomeMessage();
    await useProjectStore.getState().retryWelcomeMessage();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(useProjectStore.getState().getChatErrorForProject()).toBeNull();
    expect(
      useProjectStore.getState().getCurrentProject()?.messages.map(
        (message) => message.content,
      ),
    ).toEqual(["Welcome after retry."]);
  });

  it("forwards the selected project model to an ordinary chat request", async () => {
    useProjectStore
      .getState()
      .createProject("Creator workflows", "gemini-3.6-flash");
    fetchMock.mockResolvedValueOnce(
      Response.json({
        message: "Which creator workflow matters most?",
        documentUpdates: [],
      }),
    );

    await useProjectStore
      .getState()
      .processUserMessage("I want to help video creators.");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/chat");
    expect(requestBody().modelId).toBe("gemini-3.6-flash");
    expect(useProjectStore.getState().isLoading).toBe(false);
  });

  it("forwards stored screenshot bytes on chat and restores them on retry", async () => {
    useProjectStore
      .getState()
      .createProject("Creator workflows", "gpt-5.6-luna");
    await putChatImage({
      id: "shot-1",
      mimeType: "image/png",
      name: "checkout.png",
      bytes: new Uint8Array([1, 2, 3]).buffer,
    });
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: "Provider unavailable" }, { status: 502 }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const attachments = [
      { id: "shot-1", mimeType: "image/png" as const, name: "checkout.png" },
    ];
    await useProjectStore
      .getState()
      .processUserMessage("What do you think?", attachments);

    const sent = requestBody();
    expect(sent.messages).toEqual([
      {
        role: "user",
        content: "What do you think?",
        images: [
          {
            mimeType: "image/png",
            data: btoa(String.fromCharCode(1, 2, 3)),
          },
        ],
      },
    ]);
    const persisted = JSON.parse(
      localStorage.getItem("iceberg-storage") ?? "{}",
    ) as { state?: { projects?: Array<{ messages?: Array<Record<string, unknown>> }> } };
    const persistedJson = JSON.stringify(persisted);
    expect(persistedJson).toContain("shot-1");
    expect(persistedJson).not.toContain(btoa(String.fromCharCode(1, 2, 3)));

    const retry = useProjectStore.getState().prepareChatRetry();
    expect(retry).toEqual({
      content: "What do you think?",
      attachments,
    });
  });

  it("forwards the selected project model to Solution analysis", async () => {
    useProjectStore
      .getState()
      .createProject("Creator workflows", "gpt-5.6-luna");
    useProjectStore.getState().setPhase("solution");
    fetchMock.mockResolvedValueOnce(
      Response.json({
        message: "Let's define the paying customer.",
        state: {
          currentLevel: 1,
          levels: [],
          isComplete: false,
        },
        analysis: {
          isAllComplete: false,
          productSpec: null,
        },
      }),
    );

    await useProjectStore.getState().processUserMessage("I'm ready.");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/solution/analyze");
    expect(requestBody().modelId).toBe("gpt-5.6-luna");
    expect(useProjectStore.getState().isLoading).toBe(false);
  });

  it("forwards the product spec and brief after solution is complete", async () => {
    const productSpec: ProductSpec = {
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
    const projectId = useProjectStore
      .getState()
      .createProject("Creator workflows", "gpt-5.6-luna");
    useProjectStore.getState().setPhase("solution");
    useProjectStore.getState().setProductSpec(productSpec);
    useProjectStore.getState().setSolutionState({
      currentLevel: 5,
      levels: [],
      isComplete: true,
    });
    useProjectStore.getState().setBrief({
      ...mockBrief,
      projectId,
      markdown: "# Brief\nWaitlist first.",
    });
    fetchMock.mockResolvedValueOnce(
      Response.json({
        message: "Here are the journeys.",
        state: {
          currentLevel: 5,
          levels: [],
          isComplete: true,
        },
        analysis: {
          isAllComplete: true,
          productSpec,
        },
      }),
    );

    await useProjectStore
      .getState()
      .processUserMessage("Give me functional screen descriptions.");

    expect(fetchMock.mock.calls[0][0]).toBe("/api/solution/analyze");
    expect(requestBody()).toMatchObject({
      modelId: "gpt-5.6-luna",
      productSpec,
      briefMarkdown: "# Brief\nWaitlist first.",
    });
    expect(useProjectStore.getState().isLoading).toBe(false);
  });

  it("omits older screenshot bytes from a post-brief follow-up request", async () => {
    const projectId = useProjectStore
      .getState()
      .createProject("Creator workflows", "gpt-5.6-luna");
    await putChatImage({
      id: "old-shot",
      mimeType: "image/png",
      name: "old.png",
      bytes: new Uint8Array([1, 2, 3]).buffer,
    });
    useProjectStore.getState().setPhase("solution");
    useProjectStore.getState().setSolutionState({
      currentLevel: 5,
      levels: [],
      isComplete: true,
    });
    useProjectStore.getState().setBrief({
      ...mockBrief,
      projectId,
      markdown: "# Brief\nWaitlist first.",
    });
    useProjectStore.getState().addMessageToProject(
      projectId,
      "user",
      "Here is a screenshot.",
    );
    const firstId =
      useProjectStore.getState().getCurrentProject()?.messages.at(-1)?.id;
    useProjectStore.setState((state) => ({
      projects: state.projects.map((project) =>
        project.id === projectId
          ? {
              ...project,
              messages: project.messages.map((message) =>
                message.id === firstId
                  ? {
                      ...message,
                      attachments: [
                        {
                          id: "old-shot",
                          mimeType: "image/png" as const,
                          name: "old.png",
                        },
                      ],
                    }
                  : message,
              ),
            }
          : project,
      ),
    }));
    fetchMock.mockResolvedValueOnce(
      Response.json({
        message: "Here are the journeys.",
        state: { currentLevel: 5, levels: [], isComplete: true },
        analysis: { isAllComplete: true, productSpec: null },
      }),
    );

    await useProjectStore
      .getState()
      .processUserMessage("Give me functional screen descriptions.");

    const body = requestBody() as {
      messages: Array<{ content: string; images?: unknown[] }>;
    };
    expect(body.messages[0].images).toBeUndefined();
    expect(body.messages.at(-1)?.content).toContain(
      "Give me functional screen descriptions.",
    );
  });

  it("resolves a legacy missing project model before forwarding", async () => {
    const id = useProjectStore.getState().createProject("Legacy project");
    useProjectStore.setState((state) => ({
      projects: state.projects.map((project) => {
        if (project.id !== id) return project;
        const { modelId, ...legacyProject } = project;
        void modelId;
        return legacyProject;
      }),
    }));
    fetchMock.mockResolvedValueOnce(
      Response.json({ message: "Legacy-compatible reply." }),
    );

    await useProjectStore.getState().sendWelcomeMessage();

    expect(requestBody().modelId).toBe("gpt-5.6-luna");
  });

  it.each([null, "corrupted-model"])(
    "blocks a welcome request for an explicit invalid project model: %j",
    async (modelId) => {
      const id = useProjectStore.getState().createProject("Corrupt welcome");
      useProjectStore.setState((state) => ({
        projects: state.projects.map((project) =>
          project.id === id
            ? { ...project, modelId: modelId as never }
            : project,
        ),
      }));

      await useProjectStore.getState().sendWelcomeMessage();

      expect(fetchMock).not.toHaveBeenCalled();
      expect(
        useProjectStore.getState().getChatErrorForProject()?.kind,
      ).toBe("welcome");
      expect(
        useProjectStore.getState().getCurrentProject()?.messages,
      ).toEqual([]);
    },
  );

  it.each([
    { phase: "ideation" as const, modelId: null },
    { phase: "ideation" as const, modelId: "corrupted-model" },
    { phase: "solution" as const, modelId: null },
    { phase: "solution" as const, modelId: "corrupted-model" },
  ])(
    "blocks a $phase request for an explicit invalid project model: $modelId",
    async ({ phase, modelId }) => {
      const id = useProjectStore.getState().createProject("Corrupt chat");
      if (phase === "solution") {
        useProjectStore.getState().setPhase("solution");
      }
      useProjectStore.setState((state) => ({
        projects: state.projects.map((project) =>
          project.id === id
            ? { ...project, modelId: modelId as never }
            : project,
        ),
      }));

      await useProjectStore
        .getState()
        .processUserMessage("Keep this failed request retryable.");

      expect(fetchMock).not.toHaveBeenCalled();
      expect(
        useProjectStore.getState().getCurrentProject()?.messages,
      ).toEqual([
        expect.objectContaining({
          role: "user",
          content: "Keep this failed request retryable.",
        }),
      ]);
      expect(
        useProjectStore.getState().getChatErrorForProject()?.kind,
      ).toBe("message");
    },
  );

  it("keeps the user message without any fake assistant output on chat error", async () => {
    useProjectStore
      .getState()
      .createProject("Creator workflows", "gpt-5.6-luna");
    fetchMock.mockResolvedValueOnce(
      Response.json(
        {
          error: "The selected model returned an incomplete response.",
          message: "provider partial text",
        },
        { status: 502 },
      ),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await useProjectStore.getState().processUserMessage("Help me explore.");

    const messages =
      useProjectStore.getState().getCurrentProject()?.messages ?? [];
    expect(messages.some((message) => message.content === "provider partial text"))
      .toBe(false);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      role: "user",
      content: "Help me explore.",
    });
    expect(useProjectStore.getState().getChatErrorForProject()?.message).toBe(
      "I couldn't finish that answer. Retry to try again.",
    );
    expect(useProjectStore.getState().isLoading).toBe(false);
  });

  it("keeps only the user message and exposes a project error on Solution error", async () => {
    useProjectStore
      .getState()
      .createProject("Creator workflows", "gpt-5.6-luna");
    useProjectStore.getState().setPhase("solution");
    fetchMock.mockResolvedValueOnce(
      Response.json(
        { error: "The selected model returned invalid output." },
        { status: 502 },
      ),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await useProjectStore.getState().processUserMessage("Define the product.");

    const project = useProjectStore.getState().getCurrentProject();
    expect(project?.messages).toHaveLength(1);
    expect(project?.messages[0]).toMatchObject({
      role: "user",
      content: "Define the product.",
    });
    expect(project?.solutionState).toBeUndefined();
    expect(useProjectStore.getState().getChatErrorForProject()?.message).toBe(
      "I couldn't finish that answer. Retry to try again.",
    );
    expect(useProjectStore.getState().isLoading).toBe(false);
  });

  it("atomically prepares only the final failed user message for retry", () => {
    useProjectStore.getState().createProject("Creator workflows");
    useProjectStore.getState().addMessage("assistant", "Earlier context.");
    useProjectStore.getState().addMessage("user", "Failed message.");
    const failedMessageId =
      useProjectStore.getState().getCurrentProject()?.messages.at(-1)?.id ??
      null;
    const projectId =
      useProjectStore.getState().currentProjectId ?? "missing-project";
    useProjectStore.setState({
      chatErrorsByProject: {
        [projectId]: {
          message: "Retry available",
          kind: "message",
          failedMessageId,
        },
      },
    });

    const retryContent = useProjectStore.getState().prepareChatRetry();

    expect(retryContent).toEqual({ content: "Failed message." });
    expect(useProjectStore.getState().getChatErrorForProject()).toBeNull();
    expect(
      useProjectStore.getState().getCurrentProject()?.messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
    ).toEqual([{ role: "assistant", content: "Earlier context." }]);
  });

  it("removes only the failed message when later history exists", () => {
    useProjectStore.getState().createProject("Creator workflows");
    useProjectStore.getState().addMessage("user", "Earlier user message.");
    const failedMessageId =
      useProjectStore.getState().getCurrentProject()?.messages.at(-1)?.id ??
      null;
    useProjectStore.getState().addMessage("assistant", "Latest response.");
    const projectId =
      useProjectStore.getState().currentProjectId ?? "missing-project";
    useProjectStore.setState({
      chatErrorsByProject: {
        [projectId]: {
          message: "Stale error",
          kind: "message",
          failedMessageId,
        },
      },
    });
    const retryContent = useProjectStore.getState().prepareChatRetry();

    expect(retryContent).toEqual({ content: "Earlier user message." });
    expect(useProjectStore.getState().getChatErrorForProject()).toBeNull();
    expect(
      useProjectStore.getState().getCurrentProject()?.messages.map(
        (message) => message.content,
      ),
    ).toEqual(["Latest response."]);
  });

  it("does not delete history when there is no chat error", () => {
    useProjectStore.getState().createProject("Creator workflows");
    useProjectStore.getState().addMessage("user", "Healthy message.");
    const before = useProjectStore.getState().getCurrentProject()?.messages;

    const retryContent = useProjectStore.getState().prepareChatRetry();

    expect(retryContent).toBeNull();
    expect(useProjectStore.getState().getCurrentProject()?.messages).toEqual(
      before,
    );
  });

  it("clears the project error at retry start and keeps the map out of persistence", async () => {
    useProjectStore
      .getState()
      .createProject("Creator workflows", "gpt-5.6-luna");
    const projectId =
      useProjectStore.getState().currentProjectId ?? "missing-project";
    useProjectStore.setState({
      chatErrorsByProject: {
        [projectId]: {
          message: "Previous failure",
          kind: "message",
          failedMessageId: "transient-message-id",
        },
      },
    });
    let resolveRequest!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve;
        }),
    );

    const request = useProjectStore
      .getState()
      .processUserMessage("Retry this request.");

    expect(useProjectStore.getState().getChatErrorForProject()).toBeNull();
    const persisted = JSON.parse(
      localStorage.getItem("iceberg-storage") ?? "{}",
    ) as { state?: Record<string, unknown> };
    expect(persisted.state).not.toHaveProperty("chatError");
    expect(persisted.state).not.toHaveProperty("chatErrorKind");
    expect(persisted.state).not.toHaveProperty("chatErrorMessageId");
    expect(persisted.state).not.toHaveProperty("chatErrorsByProject");

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    resolveRequest(
      Response.json({ message: "Successful retry.", documentUpdates: [] }),
    );
    await request;

    expect(useProjectStore.getState().getChatErrorForProject()).toBeNull();
    expect(
      useProjectStore
        .getState()
        .getCurrentProject()
        ?.messages.at(-1)?.content,
    ).toBe("Successful retry.");
  });
});

describe("project-store — project-targeted mutations", () => {
  beforeEach(() => {
    resetStore();
  });

  it("updates only the explicit project while another project is current", () => {
    const projectAId = useProjectStore.getState().createProject("Project A");
    const projectBId = useProjectStore.getState().createProject("Project B");
    const backlog = {
      id: "backlog-a",
      projectId: projectAId,
      generatedAt: "2026-08-21T12:00:00.000Z",
      stories: [],
    } as Backlog;
    const solutionState = {
      currentLevel: 5,
      levels: [],
      isComplete: true,
    } as SolutionState;
    const productSpec = {
      strategy: {
        customer: "Founders",
        problem: "Slow validation",
        businessModel: "SaaS",
        successMetric: "Hours saved",
      },
      userExperience: {
        trigger: "New idea",
        format: "Web app",
        tracking: "Project based",
      },
      coreMechanics: {
        flow: "Describe then research",
        logic: "Evidence synthesis",
        inputs: "Founder context",
      },
      resultsAndTrust: {
        display: "Report",
        trustElements: "Sources",
        alternatives: "Refine",
        cta: "Build",
      },
      measurement: {
        keyMetrics: "Validated problems",
        attribution: "Project",
        roiProof: "Time saved",
      },
    } as ProductSpec;

    useProjectStore
      .getState()
      .addMessageToProject(projectAId, "assistant", "Targeted message.");
    useProjectStore
      .getState()
      .setBriefForProject(projectAId, {
        ...mockBrief,
        projectId: projectAId,
      });
    useProjectStore.getState().setBacklogForProject(projectAId, backlog);
    useProjectStore
      .getState()
      .updateDocumentByTitleForProject(projectAId, "Build Brief", [
        { id: "brief-content", type: "text", value: "# Targeted brief" },
      ]);
    useProjectStore
      .getState()
      .setSolutionStateForProject(projectAId, solutionState);
    useProjectStore
      .getState()
      .setProductSpecForProject(projectAId, productSpec);

    const state = useProjectStore.getState();
    const projectA = state.projects.find((project) => project.id === projectAId);
    const projectB = state.projects.find((project) => project.id === projectBId);
    expect(state.currentProjectId).toBe(projectBId);
    expect(projectA?.messages.map((message) => message.content)).toEqual([
      "Targeted message.",
    ]);
    expect(projectA?.brief?.projectId).toBe(projectAId);
    expect(projectA?.backlog).toEqual(backlog);
    expect(projectA?.solutionState).toEqual(solutionState);
    expect(projectA?.productSpec).toEqual(productSpec);
    expect(
      projectA?.document.sections.find(
        (section) => section.title === "Build Brief",
      )?.content,
    ).toEqual([
      { id: "brief-content", type: "text", value: "# Targeted brief" },
    ]);
    expect(projectB?.messages).toEqual([]);
    expect(projectB?.brief).toBeUndefined();
    expect(projectB?.backlog).toBeUndefined();
    expect(projectB?.solutionState).toBeUndefined();
    expect(projectB?.productSpec).toBeUndefined();
  });
});

describe("project-store — async project isolation", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const originalFetch = globalThis.fetch;

  function projectById(projectId: string) {
    return useProjectStore
      .getState()
      .projects.find((project) => project.id === projectId);
  }

  function requestBody(): Record<string, unknown> {
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    return JSON.parse(init.body as string) as Record<string, unknown>;
  }

  beforeEach(() => {
    resetStore();
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("applies a deferred chat response only to its originating project", async () => {
    const projectAId = useProjectStore
      .getState()
      .createProject("Project A", "gemini-3.5-flash");
    const projectBId = useProjectStore
      .getState()
      .createProject("Project B", "gpt-5.6-luna");
    useProjectStore.getState().loadProject(projectAId);
    const pending = deferred<Response>();
    fetchMock.mockImplementationOnce(() => pending.promise);

    const request = useProjectStore
      .getState()
      .processUserMessage("Explore the problem in A.");
    useProjectStore.getState().setProjectModel("gemini-3.6-flash");
    useProjectStore.getState().loadProject(projectBId);

    expect(useProjectStore.getState().isLoading).toBe(false);
    pending.resolve(
      Response.json({
        message: "Response for A.",
        documentUpdates: [
          {
            title: "Target Audience",
            content: [{ id: "content-a", type: "text", value: "Audience A" }],
          },
        ],
        nextPhase: "research",
      }),
    );
    await request;

    expect(requestBody().modelId).toBe("gemini-3.5-flash");
    expect(useProjectStore.getState().currentProjectId).toBe(projectBId);
    expect(projectById(projectBId)?.messages).toEqual([]);
    expect(projectById(projectBId)?.currentPhase).toBe("ideation");
    expect(
      projectById(projectBId)?.document.sections.flatMap(
        (section) => section.content,
      ),
    ).toEqual([]);
    expect(
      projectById(projectAId)?.messages.map((message) => message.content),
    ).toEqual(["Explore the problem in A.", "Response for A."]);
    expect(projectById(projectAId)?.currentPhase).toBe("research");
    expect(
      projectById(projectAId)
        ?.document.sections.find((section) => section.title === "Target Audience")
        ?.content,
    ).toEqual([{ id: "content-a", type: "text", value: "Audience A" }]);
  });

  it("keeps deferred Solution state, spec, document, and messages in project A", async () => {
    const projectAId = useProjectStore
      .getState()
      .createProject("Project A", "gpt-5.6-luna");
    useProjectStore.getState().setPhase("solution");
    const projectBId = useProjectStore
      .getState()
      .createProject("Project B", "gemini-3.6-flash");
    useProjectStore.getState().loadProject(projectAId);
    const pending = deferred<Response>();
    fetchMock.mockImplementationOnce(() => pending.promise);
    const state = {
      currentLevel: 5,
      levels: [],
      isComplete: true,
    };
    const productSpec = {
      strategy: {
        customer: "Founders",
        problem: "Slow validation",
        businessModel: "SaaS",
        successMetric: "Hours saved",
      },
      userExperience: {
        trigger: "New idea",
        format: "Web app",
        tracking: "Project based",
      },
      coreMechanics: {
        flow: "Describe then research",
        logic: "Evidence synthesis",
        inputs: "Founder context",
      },
      resultsAndTrust: {
        display: "Report",
        trustElements: "Sources",
        alternatives: "Refine",
        cta: "Build",
      },
      measurement: {
        keyMetrics: "Validated problems",
        attribution: "Project",
        roiProof: "Time saved",
      },
    };

    const request = useProjectStore
      .getState()
      .processUserMessage("Complete solution A.");
    useProjectStore.getState().loadProject(projectBId);
    pending.resolve(
      Response.json({
        message: "Solution A complete.",
        state,
        analysis: { isAllComplete: true, productSpec },
      }),
    );
    await request;

    expect(useProjectStore.getState().currentProjectId).toBe(projectBId);
    expect(projectById(projectBId)?.messages).toEqual([]);
    expect(projectById(projectBId)?.solutionState).toBeUndefined();
    expect(projectById(projectBId)?.productSpec).toBeUndefined();
    expect(
      projectById(projectAId)?.messages.map((message) => message.content),
    ).toEqual(["Complete solution A.", "Solution A complete."]);
    expect(projectById(projectAId)?.solutionState).toEqual(state);
    expect(projectById(projectAId)?.productSpec).toEqual(productSpec);
    expect(
      projectById(projectAId)
        ?.document.sections.find((section) => section.title === "Product Spec")
        ?.content,
    ).toHaveLength(1);
  });

  it("adds a Solution document card from analyze documentUpdates", async () => {
    const projectId = useProjectStore
      .getState()
      .createProject("Friendship app", "gpt-5.6-luna");
    useProjectStore.getState().setPhase("solution");
    fetchMock.mockResolvedValueOnce(
      Response.json({
        message: "C’est dans Notes : “Écrans et prompts”. Ouvre Notes pour le lire.",
        documentUpdates: [
          {
            title: "Écrans et prompts",
            content: [
              {
                id: "screen-doc",
                type: "text",
                value: "# Onboarding\nAsk the breakup date.",
              },
            ],
          },
        ],
        analysis: { isAllComplete: true },
        state: { currentLevel: 5, levels: [], isComplete: true },
      }),
    );

    await useProjectStore
      .getState()
      .processUserMessage(
        "ok créé moi document dans la section solution avec l'ensemble des ecrans/prompts",
      );

    const project = projectById(projectId);
    expect(project?.messages.at(-1)?.content).toContain("C’est dans Notes");
    expect(
      project?.document.sections.find(
        (section) => section.title === "Écrans et prompts",
      )?.content[0],
    ).toEqual({
      id: "screen-doc",
      type: "text",
      value: "# Onboarding\nAsk the breakup date.",
    });
    expect(useProjectStore.getState().openDocumentSectionTitle).toBe(
      "Écrans et prompts",
    );
    expect(useProjectStore.getState().isDocumentPanelCollapsed).toBe(false);
  });

  it("scopes a deferred error and retries only its exact failed message", async () => {
    const projectAId = useProjectStore
      .getState()
      .createProject("Project A", "gemini-3.5-flash");
    const projectBId = useProjectStore
      .getState()
      .createProject("Project B", "gpt-5.6-luna");
    useProjectStore.getState().loadProject(projectAId);
    const pending = deferred<Response>();
    fetchMock.mockImplementationOnce(() => pending.promise);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const request = useProjectStore
      .getState()
      .processUserMessage("Failed request from A.");
    useProjectStore.getState().loadProject(projectBId);
    pending.resolve(
      Response.json({ error: "Provider unavailable" }, { status: 502 }),
    );
    await request;

    expect(useProjectStore.getState().currentProjectId).toBe(projectBId);
    expect(projectById(projectBId)?.messages).toEqual([]);
    expect(
      useProjectStore.getState().getChatErrorForProject(projectAId),
    ).not.toBeNull();
    expect(useProjectStore.getState().prepareChatRetry()).toBeNull();
    expect(
      useProjectStore.getState().getChatErrorForProject(projectAId),
    ).not.toBeNull();

    useProjectStore.getState().loadProject(projectAId);
    const failedMessageId = projectById(projectAId)?.messages[0]?.id;
    useProjectStore.getState().addMessage("assistant", "Later A context.");
    expect(useProjectStore.getState().prepareChatRetry()).toEqual({
      content: "Failed request from A.",
    });
    expect(
      projectById(projectAId)?.messages.map((message) => ({
        id: message.id,
        content: message.content,
      })),
    ).toEqual([
      {
        id: expect.not.stringMatching(failedMessageId ?? ""),
        content: "Later A context.",
      },
    ]);
    expect(
      useProjectStore.getState().getChatErrorForProject(projectAId),
    ).toBeNull();
  });

  it.each(["A-first", "B-first"] as const)(
    "keeps concurrent A and B failures independently retryable when %s resolves",
    async (resolutionOrder) => {
      const projectAId = useProjectStore
        .getState()
        .createProject("Project A", "gemini-3.5-flash");
      const projectBId = useProjectStore
        .getState()
        .createProject("Project B", "gpt-5.6-luna");
      const pendingA = deferred<Response>();
      const pendingB = deferred<Response>();
      fetchMock
        .mockImplementationOnce(() => pendingA.promise)
        .mockImplementationOnce(() => pendingB.promise);
      vi.spyOn(console, "error").mockImplementation(() => undefined);

      useProjectStore.getState().loadProject(projectAId);
      const requestA = useProjectStore
        .getState()
        .processUserMessage("Failure from A.");
      useProjectStore.getState().loadProject(projectBId);
      const requestB = useProjectStore
        .getState()
        .processUserMessage("Failure from B.");
      expect(useProjectStore.getState().loadingProjectIds).toEqual(
        expect.arrayContaining([projectAId, projectBId]),
      );
      expect(useProjectStore.getState().isLoading).toBe(true);

      const failure = () =>
        Response.json({ error: "Provider unavailable" }, { status: 502 });
      if (resolutionOrder === "A-first") {
        pendingA.resolve(failure());
        await requestA;
        expect(useProjectStore.getState().isLoading).toBe(true);
        pendingB.resolve(failure());
        await requestB;
      } else {
        pendingB.resolve(failure());
        await requestB;
        expect(useProjectStore.getState().isLoading).toBe(false);
        expect(useProjectStore.getState().loadingProjectIds).toContain(
          projectAId,
        );
        pendingA.resolve(failure());
        await requestA;
      }

      expect(useProjectStore.getState().isLoading).toBe(false);
      expect(
        useProjectStore.getState().getChatErrorForProject(projectAId),
      ).toMatchObject({
        kind: "message",
        message: "I couldn't finish that answer. Retry to try again.",
      });
      expect(
        useProjectStore.getState().getChatErrorForProject(projectBId),
      ).toMatchObject({
        kind: "message",
        message: "I couldn't finish that answer. Retry to try again.",
      });

      expect(useProjectStore.getState().prepareChatRetry()).toEqual({
        content: "Failure from B.",
      });
      expect(
        useProjectStore.getState().getChatErrorForProject(projectBId),
      ).toBeNull();
      expect(
        useProjectStore.getState().getChatErrorForProject(projectAId),
      ).not.toBeNull();

      useProjectStore.getState().loadProject(projectAId);
      expect(useProjectStore.getState().isLoading).toBe(false);
      expect(useProjectStore.getState().prepareChatRetry()).toEqual({
        content: "Failure from A.",
      });
      expect(
        useProjectStore.getState().getChatErrorForProject(projectAId),
      ).toBeNull();
    },
  );

  it("keeps welcome attempt and pending ownership through A to B to A", async () => {
    const projectAId = useProjectStore
      .getState()
      .createProject("Project A", "gemini-3.5-flash");
    const projectBId = useProjectStore
      .getState()
      .createProject("Project B", "gpt-5.6-luna");
    useProjectStore.getState().loadProject(projectAId);
    const pending = deferred<Response>();
    fetchMock.mockImplementationOnce(() => pending.promise);

    const request = useProjectStore.getState().sendWelcomeMessage();
    expect(useProjectStore.getState().welcomeAttemptedProjectIds).toContain(
      projectAId,
    );
    expect(useProjectStore.getState().welcomePendingProjectIds).toContain(
      projectAId,
    );
    useProjectStore.getState().loadProject(projectBId);
    useProjectStore.getState().loadProject(projectAId);
    await useProjectStore.getState().sendWelcomeMessage();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useProjectStore.getState().welcomeSent).toBe(true);

    pending.resolve(Response.json({ message: "One welcome for A." }));
    await request;
    await useProjectStore.getState().sendWelcomeMessage();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(useProjectStore.getState().welcomePendingProjectIds).not.toContain(
      projectAId,
    );
    expect(
      projectById(projectAId)?.messages.map((message) => message.content),
    ).toEqual(["One welcome for A."]);
    expect(projectById(projectBId)?.messages).toEqual([]);
  });

  it("applies a deferred welcome response only to its originating project", async () => {
    const projectAId = useProjectStore
      .getState()
      .createProject("Project A", "gemini-3.5-flash");
    const projectBId = useProjectStore
      .getState()
      .createProject("Project B", "gpt-5.6-luna");
    useProjectStore.getState().loadProject(projectAId);
    const pending = deferred<Response>();
    fetchMock.mockImplementationOnce(() => pending.promise);

    const request = useProjectStore.getState().sendWelcomeMessage();
    useProjectStore.getState().loadProject(projectBId);
    pending.resolve(Response.json({ message: "Welcome A." }));
    await request;

    expect(requestBody().modelId).toBe("gemini-3.5-flash");
    expect(useProjectStore.getState().currentProjectId).toBe(projectBId);
    expect(projectById(projectBId)?.messages).toEqual([]);
    expect(
      projectById(projectAId)?.messages.map((message) => message.content),
    ).toEqual(["Welcome A."]);
  });

  it("keeps a deferred welcome error scoped to its originating project", async () => {
    const projectAId = useProjectStore
      .getState()
      .createProject("Project A", "gemini-3.5-flash");
    const projectBId = useProjectStore
      .getState()
      .createProject("Project B", "gpt-5.6-luna");
    useProjectStore.getState().loadProject(projectAId);
    const pending = deferred<Response>();
    fetchMock.mockImplementationOnce(() => pending.promise);

    const request = useProjectStore.getState().sendWelcomeMessage();
    useProjectStore.getState().loadProject(projectBId);
    pending.resolve(
      Response.json({ error: "Provider unavailable" }, { status: 502 }),
    );
    await request;

    expect(projectById(projectBId)?.messages).toEqual([]);
    expect(projectById(projectAId)?.messages).toEqual([]);
    expect(
      useProjectStore.getState().getChatErrorForProject(projectAId)?.kind,
    ).toBe("welcome");

    useProjectStore.getState().loadProject(projectAId);
    await useProjectStore.getState().sendWelcomeMessage();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("project-store — brief actions", () => {
  beforeEach(() => {
    resetStore();
  });

  it("setBrief is a no-op when no current project", () => {
    useProjectStore.getState().setBrief(mockBrief);
    expect(useProjectStore.getState().projects).toHaveLength(0);
  });

  it("setBrief stores the brief on the current project and updates updatedAt", async () => {
    const id = useProjectStore.getState().createProject("Test");
    const before = useProjectStore.getState().projects[0].updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    useProjectStore.getState().setBrief(mockBrief);
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj?.brief?.id).toBe("brief_test");
    expect(new Date(proj?.updatedAt ?? 0).getTime()).toBeGreaterThan(new Date(before).getTime());
  });

  it("getBrief returns the stored brief", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBrief(mockBrief);
    expect(useProjectStore.getState().getBrief()?.id).toBe("brief_test");
  });

  it("clearBrief removes the key entirely (not sets to undefined)", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBrief(mockBrief);
    useProjectStore.getState().clearBrief();
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj).toBeDefined();
    expect("brief" in (proj as object)).toBe(false);
  });

  it("clearBrief does NOT affect other fields (e.g. researchReport)", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBrief(mockBrief);
    useProjectStore.setState((s) => ({
      projects: s.projects.map((p) =>
        p.id === id
          ? {
              ...p,
              researchReport: {
                report: "r",
                title: "t",
                agents: [],
                insights: [],
                topProblems: [],
                stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
                completedAt: new Date(),
              },
            }
          : p,
      ),
    }));
    useProjectStore.getState().clearBrief();
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj?.researchReport).toBeDefined();
  });
});

import type { BacklogStory } from "@/types";

function makeStory(id: string, title: string, priority: BacklogStory["priority"] = "P0"): BacklogStory {
  return {
    id,
    title,
    priority,
    acceptanceCriteria: [{ id: `ac_${id}`, given: "G", when: "W", then: "T" }],
  };
}

function makeBacklog(stories: BacklogStory[]): Backlog {
  return {
    id: "bkl_1",
    projectId: "proj_1",
    generatedAt: new Date().toISOString(),
    stories,
  };
}

describe("project-store — backlog actions", () => {
  beforeEach(() => {
    resetStore();
  });

  it("setBacklog stores the backlog on the current project", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A"), makeStory("s2", "B")]));
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj?.backlog?.stories).toHaveLength(2);
  });

  it("setBacklog is a no-op when no current project", () => {
    useProjectStore.getState().setBacklog(makeBacklog([]));
    expect(useProjectStore.getState().projects).toHaveLength(0);
  });

  it("updateStory applies the patch and leaves other stories untouched", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A"), makeStory("s2", "B")]));
    useProjectStore.getState().updateStory("s2", { title: "B-updated", priority: "P1" });
    const stories = useProjectStore.getState().getBacklog()?.stories;
    expect(stories?.[0].title).toBe("A");
    expect(stories?.[1].title).toBe("B-updated");
    expect(stories?.[1].priority).toBe("P1");
  });

  it("updateStory with unknown id is a no-op", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
    useProjectStore.getState().updateStory("nonexistent", { title: "X" });
    expect(useProjectStore.getState().getBacklog()?.stories[0].title).toBe("A");
  });

  describe("splitStory (critical — off-by-one risk)", () => {
    it("splits the FIRST story and preserves order", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(
        makeBacklog([makeStory("s1", "A"), makeStory("s2", "B"), makeStory("s3", "C")]),
      );
      useProjectStore.getState().splitStory("s1", [makeStory("s1a", "A1"), makeStory("s1b", "A2")]);
      expect(useProjectStore.getState().getBacklog()?.stories.map((s) => s.title)).toEqual(["A1", "A2", "B", "C"]);
    });

    it("splits the LAST story correctly", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(
        makeBacklog([makeStory("s1", "A"), makeStory("s2", "B"), makeStory("s3", "C")]),
      );
      useProjectStore.getState().splitStory("s3", [makeStory("s3a", "C1"), makeStory("s3b", "C2")]);
      expect(useProjectStore.getState().getBacklog()?.stories.map((s) => s.title)).toEqual(["A", "B", "C1", "C2"]);
    });

    it("splits a MIDDLE story preserving before + after", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(
        makeBacklog([makeStory("s1", "A"), makeStory("s2", "B"), makeStory("s3", "C")]),
      );
      useProjectStore.getState().splitStory("s2", [makeStory("s2a", "B1"), makeStory("s2b", "B2")]);
      expect(useProjectStore.getState().getBacklog()?.stories.map((s) => s.title)).toEqual(["A", "B1", "B2", "C"]);
    });

    it("is a no-op for unknown story id", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
      useProjectStore.getState().splitStory("nonexistent", [makeStory("x", "X")]);
      expect(useProjectStore.getState().getBacklog()?.stories.map((s) => s.title)).toEqual(["A"]);
    });

    it("accepts 3+ new stories", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
      useProjectStore.getState().splitStory("s1", [makeStory("a", "X"), makeStory("b", "Y"), makeStory("c", "Z")]);
      expect(useProjectStore.getState().getBacklog()?.stories.map((s) => s.title)).toEqual(["X", "Y", "Z"]);
    });
  });

  it("deleteStory removes exactly one story", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(
      makeBacklog([makeStory("s1", "A"), makeStory("s2", "B"), makeStory("s3", "C")]),
    );
    useProjectStore.getState().deleteStory("s2");
    expect(useProjectStore.getState().getBacklog()?.stories.map((s) => s.title)).toEqual(["A", "C"]);
  });

  it("clearBacklog removes the key entirely (not sets to undefined)", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
    useProjectStore.getState().clearBacklog();
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect("backlog" in (proj as object)).toBe(false);
  });

  it("clearBacklog does NOT affect brief or other fields", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBrief(mockBrief);
    useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
    useProjectStore.getState().clearBacklog();
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj?.brief).toBeDefined();
  });
});

describe("project-store — clearDocumentContent", () => {
  beforeEach(() => {
    resetStore();
  });

  it("empties generated section content and keeps the titles", () => {
    useProjectStore.getState().createProject("Alpha");
    useProjectStore.getState().updateDocumentByTitle("Core Problem", [
      { id: "c1", type: "text", value: "People waste time." },
    ]);

    useProjectStore.getState().clearDocumentContent();

    const project = useProjectStore.getState().getCurrentProject();
    const section = project?.document.sections.find(
      (candidate) => candidate.title === "Core Problem",
    );
    expect(section).toBeDefined();
    expect(section?.content).toEqual([]);
    expect(project?.document.sections.some((candidate) => candidate.title === "Core Problem")).toBe(
      true,
    );
  });
});

describe("project-store — updateDocumentByTitle (regression)", () => {
  beforeEach(() => {
    resetStore();
  });

  it("REGRESSION: appends to an existing section by title (legacy behavior)", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().updateDocumentByTitle("Product Spec", [
      { id: "c1", type: "text", value: "First write" },
    ]);
    useProjectStore.getState().updateDocumentByTitle("Product Spec", [
      { id: "c2", type: "text", value: "Second write" },
    ]);
    const proj = useProjectStore.getState().getCurrentProject();
    const section = proj?.document.sections.find((s) => s.title === "Product Spec");
    expect(section?.content).toHaveLength(2);
    expect((section?.content[1].value as string)).toBe("Second write");
  });

  it("REGRESSION: partial-title match still works (legacy)", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().updateDocumentByTitle("Product", [
      { id: "c1", type: "text", value: "by partial title" },
    ]);
    const proj = useProjectStore.getState().getCurrentProject();
    const section = proj?.document.sections.find((s) => s.title === "Product Spec");
    expect(section?.content).toHaveLength(1);
  });

  it("NEW: auto-creates a section when title is missing", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().updateDocumentByTitle("Build Brief", [
      { id: "c1", type: "text", value: "brief markdown" },
    ]);
    const proj = useProjectStore.getState().getCurrentProject();
    const section = proj?.document.sections.find((s) => s.title === "Build Brief");
    expect(section).toBeDefined();
    expect(section?.content).toHaveLength(1);
  });

  it("auto-creates under the current phase", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setPhase("solution");
    useProjectStore.getState().updateDocumentByTitle("Totally New Section", [
      { id: "c1", type: "text", value: "v" },
    ]);
    const proj = useProjectStore.getState().getCurrentProject();
    const section = proj?.document.sections.find((s) => s.title === "Totally New Section");
    expect(section?.phase).toBe("solution");
  });
});

function makeAgentDef(id: string, overrides: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    id,
    name: `Agent ${id}`,
    emoji: "🧪",
    sourceId: "tavily",
    description: "test agent",
    category: "discussions",
    queryTemplate: "{topic}",
    sourceParams: { maxItems: 10 },
    intensityWeight: 0.5,
    minResultsToBeUseful: 1,
    ...overrides,
  };
}

describe("project-store — userAgentCatalog actions", () => {
  beforeEach(() => {
    resetStore();
  });

  it("getUserAgentCatalog defaults to an empty array", () => {
    expect(useProjectStore.getState().getUserAgentCatalog()).toEqual([]);
  });

  it("saveUserAgent inserts a new agent", () => {
    const agent = makeAgentDef("custom-one");
    useProjectStore.getState().saveUserAgent(agent);
    expect(useProjectStore.getState().getUserAgentCatalog()).toEqual([agent]);
  });

  it("saveUserAgent upserts (replaces) an existing agent by id", () => {
    const v1 = makeAgentDef("custom-one", { name: "V1" });
    const v2 = makeAgentDef("custom-one", { name: "V2" });
    const other = makeAgentDef("custom-two");
    useProjectStore.getState().saveUserAgent(v1);
    useProjectStore.getState().saveUserAgent(other);
    useProjectStore.getState().saveUserAgent(v2);
    const cat = useProjectStore.getState().getUserAgentCatalog();
    expect(cat).toHaveLength(2);
    expect(cat.find((a) => a.id === "custom-one")?.name).toBe("V2");
    expect(cat.find((a) => a.id === "custom-two")?.name).toBe("Agent custom-two");
  });

  it("deleteUserAgent removes by id and is a no-op for unknown ids", () => {
    useProjectStore.getState().saveUserAgent(makeAgentDef("a"));
    useProjectStore.getState().saveUserAgent(makeAgentDef("b"));
    useProjectStore.getState().deleteUserAgent("a");
    useProjectStore.getState().deleteUserAgent("nonexistent");
    const cat = useProjectStore.getState().getUserAgentCatalog();
    expect(cat.map((a) => a.id)).toEqual(["b"]);
  });
});
