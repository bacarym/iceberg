import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import { ScopingWizard } from "./scoping-wizard";
import type { Backlog, BacklogStory, ProductSpec } from "@/types";

function makeStory(id: string, title: string): BacklogStory {
  return {
    id,
    title,
    priority: "P0",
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

const baseProps = {
  projectName: "Test",
  projectId: "proj_1",
  modelId: "gemini-3.5-flash" as const,
  productSpecForRefine: productSpec,
  onUpdateStory: vi.fn(),
  onSplitStory: vi.fn(),
  onDeleteStory: vi.fn(),
  onRegenerateBacklog: vi.fn(),
};

describe("<ScopingWizard>", () => {
  beforeEach(() => {
    baseProps.onUpdateStory.mockClear();
    baseProps.onSplitStory.mockClear();
    baseProps.onDeleteStory.mockClear();
    baseProps.onRegenerateBacklog.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the first story by default", () => {
    const backlog = makeBacklog([makeStory("s1", "Story A"), makeStory("s2", "Story B")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    expect(screen.getByText(/Story 1 of 2/)).toBeDefined();
    expect(screen.getByDisplayValue("Story A")).toBeDefined();
  });

  it("Next/Previous navigation clamps to valid range", () => {
    const backlog = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);

    fireEvent.click(screen.getByText(/◀ Previous/));
    expect(screen.getByText(/Story 1 of 2/)).toBeDefined();

    fireEvent.click(screen.getByText(/Next ▶/));
    expect(screen.getByText(/Story 2 of 2/)).toBeDefined();

    fireEvent.click(screen.getByText(/Next ▶/));
    expect(screen.getByText(/Story 2 of 2/)).toBeDefined();
  });

  it("editing the title triggers onUpdateStory with the patch", () => {
    const backlog = makeBacklog([makeStory("s1", "Original")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    const textarea = screen.getByDisplayValue("Original");
    fireEvent.change(textarea, { target: { value: "Rewritten title" } });
    expect(baseProps.onUpdateStory).toHaveBeenCalledWith("s1", { title: "Rewritten title" });
  });

  it("changing priority select calls onUpdateStory", () => {
    const backlog = makeBacklog([makeStory("s1", "A")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    const priority = screen.getAllByDisplayValue("P0")[0];
    fireEvent.change(priority, { target: { value: "P1" } });
    expect(baseProps.onUpdateStory).toHaveBeenCalledWith("s1", { priority: "P1" });
  });

  it("Delete opens a modal and only calls onDeleteStory on confirm", () => {
    const backlog = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);

    fireEvent.click(screen.getByText(/🗑 Delete/));
    expect(screen.getByText(/Delete this story\?/)).toBeDefined();
    expect(baseProps.onDeleteStory).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(baseProps.onDeleteStory).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(/🗑 Delete/));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(baseProps.onDeleteStory).toHaveBeenCalledWith("s1");
  });

  it("shows empty-state when backlog has no stories", () => {
    const backlog = makeBacklog([]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    expect(screen.getByText(/No stories in the backlog/i)).toBeDefined();
  });

  it("safeIndex clamps when stories array shrinks", () => {
    const backlog = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B"), makeStory("s3", "C")]);
    const { rerender } = render(<ScopingWizard backlog={backlog} {...baseProps} />);
    fireEvent.click(screen.getByText(/Next ▶/));
    fireEvent.click(screen.getByText(/Next ▶/));
    expect(screen.getByText(/Story 3 of 3/)).toBeDefined();
    const shrunk = makeBacklog([makeStory("s1", "A")]);
    rerender(<ScopingWizard backlog={shrunk} {...baseProps} />);
    expect(screen.getByText(/Story 1 of 1/)).toBeDefined();
  });

  it("Table mode toggle shows all stories", () => {
    const backlog = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B"), makeStory("s3", "C")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    fireEvent.click(screen.getByText("Table"));
    expect(screen.getByText("A")).toBeDefined();
    expect(screen.getByText("B")).toBeDefined();
    expect(screen.getByText("C")).toBeDefined();
  });

  it("Regenerate button opens confirm modal, calls onRegenerateBacklog only on confirm", () => {
    const backlog = makeBacklog([makeStory("s1", "A")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    // Header "Regenerate" button — opens modal
    const headerRegenButtons = screen.getAllByRole("button", { name: /Regenerate/ });
    fireEvent.click(headerRegenButtons[0]);
    expect(screen.getByText(/Regenerate backlog\?/)).toBeDefined();
    // Modal "Regenerate" button — confirms (last rendered with that label)
    const allRegen = screen.getAllByRole("button", { name: "Regenerate" });
    fireEvent.click(allRegen[allRegen.length - 1]);
    expect(baseProps.onRegenerateBacklog).toHaveBeenCalled();
  });

  it("includes its typed modelId prop in every refinement request", async () => {
    const backlog = makeBacklog([makeStory("s1", "Story A")]);
    const splitStories = [
      makeStory("split-1", "Split story A"),
      makeStory("split-2", "Split story B"),
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          stories: [
            {
              ...backlog.stories[0],
              acceptanceCriteria: [
                { id: "ac-new", given: "G2", when: "W2", then: "T2" },
              ],
            },
          ],
        }),
      )
      .mockResolvedValueOnce(Response.json({ stories: splitStories }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);

    fireEvent.click(screen.getByRole("button", { name: /Regen AC/ }));
    await waitFor(() => expect(baseProps.onUpdateStory).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /Split/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    const requestBodies = fetchMock.mock.calls.map(
      ([, init]) =>
        JSON.parse((init as RequestInit).body as string) as {
          action: string;
          modelId?: string;
          context?: { productSpec?: ProductSpec };
        },
    );
    expect(requestBodies).toEqual([
      expect.objectContaining({
        action: "regenerate-ac",
        modelId: "gemini-3.5-flash",
        context: expect.objectContaining({ productSpec }),
      }),
      expect.objectContaining({
        action: "split",
        modelId: "gemini-3.5-flash",
        context: expect.objectContaining({ productSpec }),
      }),
    ]);
  });

  it.each([null, "corrupted-model"])(
    "blocks refinement for an explicit invalid project model: %j",
    async (modelId) => {
      const backlog = makeBacklog([makeStory("s1", "Story A")]);
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      render(
        <ScopingWizard
          backlog={backlog}
          {...baseProps}
          modelId={modelId as never}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: /Regen AC/ }));

      expect(
        await screen.findByText(/unsupported.*model/i),
      ).toBeDefined();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});
