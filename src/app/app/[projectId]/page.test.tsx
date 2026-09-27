import {
  act,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const navigation = vi.hoisted(() => ({
  replace: vi.fn(),
}));

const storeState = vi.hoisted(() => {
  const report = {
    title: "Creator workflows",
    topProblems: [
      {
        problem: "Repurposing takes too long",
        intensity: 8,
        mentions: 42,
        evidence: "42 recurring complaints",
      },
    ],
    insights: ["Creators repeat the same edits."],
  };
  const project = {
    id: "project-1",
    name: "Creator workflows",
    modelId: "gemini-3.5-flash" as unknown,
    currentPhase: "solution",
    phases: {},
    document: { sections: [] },
    messages: [],
  };

  return {
    report,
    project,
    projects: [project],
    currentProjectId: "project-1",
    getCurrentProject: vi.fn(() => project),
    createProject: vi.fn(),
    loadProject: vi.fn(),
    sendWelcomeMessage: vi.fn(),
    startDiscovery: vi.fn(),
    setPhase: vi.fn(),
    processUserMessage: vi.fn(),
    isLoading: false,
    isSidebarCollapsed: false,
    isDocumentPanelCollapsed: false,
    toggleSidebar: vi.fn(),
    toggleDocumentPanel: vi.fn(),
    welcomeSent: true,
    getResearchReport: vi.fn(() => report),
    getSelectedProblem: vi.fn(() => report.topProblems[0]),
    addMessageToProject: vi.fn(),
    openDocumentSectionTitle: null as string | null,
  };
});

vi.mock("next/navigation", () => ({
  useParams: () => ({ projectId: "project-1" }),
  useRouter: () => navigation,
}));
vi.mock("@/store/project-store", () => ({
  useProjectStore: () => storeState,
}));
vi.mock("@/components/sidebar/sidebar", () => ({
  Sidebar: () => <div data-testid="workspace-sidebar" />,
}));
vi.mock("@/components/chat/chat-panel", () => ({
  ChatPanel: ({
    solutionWelcomeError,
    solutionWelcomePending,
    onRetrySolutionWelcome,
    onDismissSolutionWelcome,
  }: {
    solutionWelcomeError?: string | null;
    solutionWelcomePending?: boolean;
    onRetrySolutionWelcome?: () => void;
    onDismissSolutionWelcome?: () => void;
  }) => (
    <div data-testid="workspace-chat">
      <button
        type="button"
        aria-label="Solution welcome model menu"
        disabled={solutionWelcomePending}
      />
      {solutionWelcomeError && (
        <div role="alert">
          <span>{solutionWelcomeError}</span>
          <button onClick={onRetrySolutionWelcome}>Retry solution welcome</button>
          <button onClick={onDismissSolutionWelcome}>Dismiss solution welcome</button>
        </div>
      )}
    </div>
  ),
}));
vi.mock("@/components/document/document-panel", () => ({
  DocumentPanel: () => <div data-testid="workspace-document" />,
}));

import AppPage from "./page";

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

describe("<AppPage> Solution welcome model forwarding", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    storeState.project.modelId = "gemini-3.5-flash";
    storeState.project.currentPhase = "solution";
    storeState.project.messages = [];
    storeState.projects = [storeState.project];
    storeState.currentProjectId = "project-1";
    storeState.addMessageToProject.mockClear();
    storeState.startDiscovery.mockClear();
    storeState.sendWelcomeMessage.mockClear();
    storeState.openDocumentSectionTitle = null;
    fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ message: "Contextual welcome" }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function renderAndFlushWelcome() {
    render(<AppPage />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
  }

  it("renders the project as a conversation and document split without a desktop sidebar", () => {
    render(<AppPage />);

    expect(screen.getByTestId("workspace-chat")).toBeDefined();
    expect(screen.getByTestId("workspace-document")).toBeDefined();
    expect(screen.queryByTestId("workspace-sidebar")).toBeNull();
    expect(
      screen.getByTestId("workspace-document").parentElement?.className,
    ).toContain("workspace-panel-plain");
  });

  it("starts discovery from the submitted topic even when a previous welcome was already sent", async () => {
    storeState.project.currentPhase = "ideation";
    storeState.welcomeSent = true;
    await renderAndFlushWelcome();
    expect(storeState.startDiscovery).toHaveBeenCalledTimes(1);
    expect(storeState.sendWelcomeMessage).not.toHaveBeenCalled();
  });

  it("opens notes as a full-screen sheet from the mobile bar", () => {
    render(<AppPage />);

    fireEvent.click(screen.getByRole("button", { name: "Open research document" }));

    expect(screen.getByRole("dialog", { name: "Research notes" })).toBeDefined();
    expect(screen.getAllByTestId("workspace-document").length).toBeGreaterThan(1);

    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens Notes when a document card is created", () => {
    storeState.openDocumentSectionTitle = "Écrans et prompts";
    render(<AppPage />);

    expect(screen.getByRole("dialog", { name: "Research notes" })).toBeDefined();
  });

  it("forwards the selected project model to the Solution welcome route", async () => {
    await renderAndFlushWelcome();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({
      modelId: "gemini-3.5-flash",
    });
    expect(storeState.addMessageToProject).toHaveBeenCalledTimes(1);
    expect(storeState.addMessageToProject).toHaveBeenCalledWith(
      "project-1",
      "assistant",
      "Contextual welcome",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("resolves a legacy project without modelId to Luna", async () => {
    storeState.project.modelId = undefined;

    await renderAndFlushWelcome();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({
      modelId: "gpt-5.6-luna",
    });
  });

  it.each([null, "corrupted-model"])(
    "blocks Solution welcome for an explicit invalid project model: %j",
    async (modelId) => {
      storeState.project.modelId = modelId;

      await renderAndFlushWelcome();

      expect(fetchMock).not.toHaveBeenCalled();
      expect(screen.getByRole("alert").textContent).toContain(
        "We couldn't start the Solution phase.",
      );

      await act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: "Retry solution welcome" }),
        );
        await Promise.resolve();
      });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(storeState.addMessageToProject).not.toHaveBeenCalled();
    },
  );

  it.each([502, 503])(
    "shows a retryable error without adding a fake assistant message on %s",
    async (status) => {
      fetchMock.mockResolvedValueOnce(
        Response.json({ error: "Provider unavailable" }, { status }),
      );

      await renderAndFlushWelcome();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(storeState.addMessageToProject).not.toHaveBeenCalled();
      expect(screen.getByRole("alert").textContent).toContain(
        "We couldn't start the Solution phase.",
      );
    },
  );

  it("shows a retryable error without adding a fake message on network failure", async () => {
    fetchMock.mockRejectedValueOnce(new Error("Network unavailable"));

    await renderAndFlushWelcome();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storeState.addMessageToProject).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeDefined();
  });

  it("retries exactly once with the same model and context, then appends one welcome", async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({ error: "Provider unavailable" }, { status: 502 }),
      )
      .mockResolvedValueOnce(
        Response.json({ message: "Welcome after retry" }),
      );
    await renderAndFlushWelcome();
    const firstBody = (fetchMock.mock.calls[0][1] as RequestInit).body;

    await act(async () => {
      fireEvent.click(
        screen.getByRole("button", { name: "Retry solution welcome" }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[1][1] as RequestInit).body).toBe(firstBody);
    expect(storeState.addMessageToProject).toHaveBeenCalledTimes(1);
    expect(storeState.addMessageToProject).toHaveBeenCalledWith(
      "project-1",
      "assistant",
      "Welcome after retry",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps one pending welcome on its starting model when the project model changes", async () => {
    const pending = deferred<Response>();
    let requestSignal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce(
      (_input: RequestInfo | URL, init?: RequestInit) => {
        requestSignal = init?.signal as AbortSignal | undefined;
        return pending.promise;
      },
    );
    const { rerender } = render(<AppPage />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    const modelMenu = screen.getByRole("button", {
      name: "Solution welcome model menu",
    }) as HTMLButtonElement;
    expect(modelMenu.disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(
      JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string),
    ).toMatchObject({ modelId: "gemini-3.5-flash" });

    storeState.project.modelId = "gpt-5.6-luna";
    storeState.projects = [storeState.project];
    rerender(<AppPage />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(requestSignal?.aborted).toBe(false);
    expect(modelMenu.disabled).toBe(true);

    await act(async () => {
      pending.resolve(Response.json({ message: "Welcome from the snapshot." }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storeState.addMessageToProject).toHaveBeenCalledWith(
      "project-1",
      "assistant",
      "Welcome from the snapshot.",
    );
    expect(modelMenu.disabled).toBe(false);
  });

  it("dismisses the welcome error without retrying or adding a message", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: "Provider unavailable" }, { status: 503 }),
    );
    await renderAndFlushWelcome();

    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss solution welcome" }),
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storeState.addMessageToProject).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("aborts a pending welcome when the active project changes", async () => {
    const pending = deferred<Response>();
    let requestSignal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce(
      (_input: RequestInfo | URL, init?: RequestInit) => {
        requestSignal = init?.signal as AbortSignal | undefined;
        return pending.promise;
      },
    );
    const { rerender } = render(<AppPage />);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(requestSignal?.aborted).toBe(false);

    storeState.currentProjectId = "project-2";
    storeState.projects = [
      storeState.project,
      {
        ...storeState.project,
        id: "project-2",
        currentPhase: "ideation",
        messages: [],
      },
    ];
    rerender(<AppPage />);

    expect(requestSignal?.aborted).toBe(true);
    await act(async () => {
      pending.resolve(Response.json({ message: "Obsolete project welcome." }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(storeState.addMessageToProject).not.toHaveBeenCalled();
  });

  it.each(["success", "error"] as const)(
    "aborts and ignores an obsolete %s while a re-entry starts a fresh request",
    async (obsoleteResult) => {
      const first = deferred<Response>();
      const second = deferred<Response>();
      let firstSignal: AbortSignal | undefined;
      fetchMock
        .mockImplementationOnce(
          (_input: RequestInfo | URL, init?: RequestInit) => {
            firstSignal = init?.signal as AbortSignal | undefined;
            return first.promise;
          },
        )
        .mockImplementationOnce(() => second.promise);
      const { rerender } = render(<AppPage />);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(firstSignal?.aborted).toBe(false);

      storeState.project.currentPhase = "research";
      storeState.projects = [storeState.project];
      rerender(<AppPage />);
      expect(firstSignal?.aborted).toBe(true);

      storeState.project.currentPhase = "solution";
      storeState.projects = [storeState.project];
      rerender(<AppPage />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);

      await act(async () => {
        first.resolve(
          obsoleteResult === "success"
            ? Response.json({ message: "Obsolete welcome" })
            : Response.json(
                { error: "Obsolete provider failure" },
                { status: 502 },
              ),
        );
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(storeState.addMessageToProject).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).toBeNull();

      await act(async () => {
        second.resolve(Response.json({ message: "Current welcome" }));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(storeState.addMessageToProject).toHaveBeenCalledTimes(1);
      expect(storeState.addMessageToProject).toHaveBeenCalledWith(
        "project-1",
        "assistant",
        "Current welcome",
      );
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );
});
