import { describe, it, expect, beforeEach } from "vitest";
import { useProjectStore } from "./project-store";
import type { Brief } from "@/types";

function resetStore() {
  useProjectStore.setState({
    projects: [],
    currentProjectId: null,
    isLoading: false,
    isSidebarCollapsed: false,
    isDocumentPanelCollapsed: false,
    welcomeSent: false,
    topic: "",
    selectedProblem: null,
  });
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
