import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentPanel } from "./document-panel";
import type { Document } from "@/types";

const clearDocumentContent = vi.fn();
const openDocumentSection = vi.fn();
const storeState = {
  clearDocumentContent,
  openDocumentSectionTitle: null as string | null,
  openDocumentSection,
};

vi.mock("@/store/project-store", () => ({
  useProjectStore: (
    selector?: (state: typeof storeState) => unknown,
  ) => (selector ? selector(storeState) : storeState),
}));

const exportMocks = vi.hoisted(() => ({
  copyToClipboard: vi.fn(async () => true),
  exportAsMarkdown: vi.fn(),
  exportAsPDF: vi.fn(),
  exportAsText: vi.fn(),
  exportAsWord: vi.fn(),
  generateMarkdown: vi.fn(() => "# Alpha"),
}));

vi.mock("@/lib/export", () => exportMocks);

const documentWithContent: Document = {
  id: "d1",
  projectName: "Alpha",
  createdAt: new Date("2026-04-24T10:00:00.000Z"),
  updatedAt: new Date("2026-04-24T10:00:00.000Z"),
  sections: [
    {
      id: "s1",
      phase: "ideation",
      title: "Core Problem",
      order: 2,
      content: [{ id: "c1", type: "text", value: "People waste time." }],
    },
    {
      id: "s2",
      phase: "research",
      title: "Research Report",
      order: 5,
      content: [{ id: "c2", type: "text", value: "Creators repeat the same cutdowns." }],
    },
    {
      id: "s-empty",
      phase: "solution",
      title: "Empty Spec",
      order: 8,
      content: [],
    },
    {
      id: "s3",
      phase: "solution",
      title: "Product Spec",
      order: 9,
      content: [
        {
          id: "c3",
          type: "text",
          value: JSON.stringify(
            {
              strategy: {
                customer: "Casual bettors",
                problem: "They lack a simple way to stay in control.",
                businessModel: "SaaS",
                successMetric: "Weekly retention",
              },
              userExperience: {
                trigger: "After a loss",
                format: "iOS app",
                tracking: "On-device notes",
              },
              coreMechanics: {
                flow: "Check in, then decide",
                logic: "Never chase a loss",
                inputs: "Stake and mood",
              },
              resultsAndTrust: {
                display: "Streak",
                trustElements: "Local data",
                alternatives: "Pause",
                cta: "Continue",
              },
              measurement: {
                keyMetrics: "Retention",
                attribution: "Events",
                roiProof: "Before and after",
              },
            },
            null,
            2,
          ),
        },
      ],
    },
  ],
};

describe("<DocumentPanel>", () => {
  beforeEach(() => {
    storeState.openDocumentSectionTitle = null;
    clearDocumentContent.mockClear();
    openDocumentSection.mockClear();
  });

  it("opens a generated document when the store requests a section", () => {
    storeState.openDocumentSectionTitle = "Research Report";
    render(
      <DocumentPanel
        document={documentWithContent}
        currentPhase="research"
      />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Research Report" })).toBeDefined();
    expect(screen.getByText("Creators repeat the same cutdowns.")).toBeDefined();
  });

  it("lists generated documents as portrait cards sorted by stage", () => {
    render(
      <DocumentPanel
        document={documentWithContent}
        currentPhase="research"
      />,
    );

    expect(screen.getByText("Discover")).toBeDefined();
    expect(screen.getByText("Validate")).toBeDefined();
    expect(screen.getByText("Solution")).toBeDefined();
    expect(screen.getByRole("button", { name: "Core Problem" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Research Report" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Product Spec" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Documents" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Document actions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Collapse research document" })).toBeNull();
    expect(screen.queryByRole("heading", { level: 1, name: "Alpha" })).toBeNull();
    expect(screen.queryByText("Empty Spec")).toBeNull();
    expect(screen.queryByTestId("document-reader-card")).toBeNull();
    expect(document.body.textContent).not.toContain("{");
  });

  it("renders a product spec as a document, not JSON", () => {
    render(
      <DocumentPanel
        document={documentWithContent}
        currentPhase="solution"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Product Spec" }));

    expect(screen.getByRole("heading", { level: 1, name: "Product Spec" })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Strategy" })).toBeDefined();
    expect(screen.getByText("Customer")).toBeDefined();
    expect(screen.getByText("Casual bettors")).toBeDefined();
    expect(screen.queryByText(/"strategy"/)).toBeNull();
    expect(document.body.textContent).not.toContain("{");
  });

  it("opens a document from a card and returns to the library with the close cross", () => {
    render(
      <DocumentPanel
        document={documentWithContent}
        currentPhase="research"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Research Report" }));

    expect(screen.getByTestId("document-reader-card")).toBeDefined();
    expect(screen.getByRole("heading", { level: 1, name: "Research Report" })).toBeDefined();
    expect(screen.getByText("Creators repeat the same cutdowns.")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Close document" }));

    expect(screen.getByRole("button", { name: "Research Report" })).toBeDefined();
    expect(screen.queryByRole("heading", { level: 1, name: "Research Report" })).toBeNull();
    expect(screen.queryByTestId("document-reader-card")).toBeNull();
    expect(openDocumentSection).toHaveBeenCalledWith(null);
  });

  it("exposes Copy, Delete, Download from an open document", () => {
    render(
      <DocumentPanel
        document={documentWithContent}
        currentPhase="ideation"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Core Problem" }));
    fireEvent.click(screen.getByRole("button", { name: "Document actions" }));
    expect(screen.getByRole("menuitem", { name: "Copy" })).toBeDefined();
    const deleteItem = screen.getByRole("menuitem", { name: "Delete" });
    expect(deleteItem.className).toContain("workspace-menu-item-danger");
    expect(screen.getByRole("menuitem", { name: "Download" })).toBeDefined();

    fireEvent.click(screen.getByRole("menuitem", { name: "Download" }));
    expect(screen.getByRole("menuitem", { name: "Word" })).toBeDefined();
  });

  it("asks before clearing generated content", () => {
    render(
      <DocumentPanel
        document={documentWithContent}
        currentPhase="ideation"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Core Problem" }));
    fireEvent.click(screen.getByRole("button", { name: "Document actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(screen.getByRole("dialog", { name: "Delete document content?" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(clearDocumentContent).toHaveBeenCalledTimes(1);
  });
});
