import { describe, it, expect, beforeEach } from "vitest";
import { useProjectStore } from "./project-store";
import type { AgentDefinition, Brief } from "@/types";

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
    userAgentCatalog: [],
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

import type { Backlog, BacklogStory } from "@/types";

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
