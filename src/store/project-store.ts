"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { generateId } from "@/lib/utils";
import type { Project, Phase, Message, Document, DocumentSection, DocumentContent, ResearchReport, ResearchProblem, SolutionState, ProductSpec, AgentDefinition } from "@/types";

interface ProjectState {
  // Multi-project support
  projects: Project[];
  currentProjectId: string | null;
  
  // UI State
  isLoading: boolean;
  isSidebarCollapsed: boolean;
  isDocumentPanelCollapsed: boolean;
  welcomeSent: boolean;
  topic: string;
  selectedProblem: ResearchProblem | null; // Problem selected for ideation

  // Research v2 M3 — user-saved custom agents (persisted)
  userAgentCatalog: AgentDefinition[];

  // Computed
  getCurrentProject: () => Project | null;

  // Project Actions
  createProject: (name: string) => string;
  loadProject: (projectId: string) => void;
  deleteProject: (projectId: string) => void;
  
  // Phase Actions
  setPhase: (phase: Phase) => void;
  setTopic: (topic: string) => void;
  completePhase: (phase: Phase) => void;
  
  // Message Actions
  addMessage: (role: Message["role"], content: string, metadata?: Message["metadata"]) => void;
  processUserMessage: (content: string) => Promise<void>;
  sendWelcomeMessage: () => Promise<void>;
  
  // Document Actions
  updateDocument: (sectionId: string, content: DocumentSection["content"]) => void;
  updateDocumentByTitle: (title: string, content: DocumentContent[]) => void;
  addDocumentSection: (phase: Phase, title: string) => string;
  
  // Research Actions
  setResearchReport: (report: ResearchReport) => void;
  getResearchReport: () => ResearchReport | undefined;

  // Research v2 Actions (runs)
  createResearchRun: (run: import("@/types").ResearchRun) => void;
  updateResearchRun: (runId: string, patch: Partial<import("@/types").ResearchRun>) => void;
  getResearchRuns: () => import("@/types").ResearchRun[];
  getLatestRun: () => import("@/types").ResearchRun | null;
  wrapLegacyRunIfNeeded: () => void;

  // Research v2 M3 — user agent catalog
  saveUserAgent: (agent: AgentDefinition) => void;
  deleteUserAgent: (id: string) => void;
  getUserAgentCatalog: () => AgentDefinition[];

  // Brief Actions (Solution finalization)
  setBrief: (brief: import("@/types").Brief) => void;
  getBrief: () => import("@/types").Brief | undefined;
  clearBrief: () => void;

  // Backlog Actions (Solution finalization — Scoping)
  setBacklog: (backlog: import("@/types").Backlog) => void;
  getBacklog: () => import("@/types").Backlog | undefined;
  updateStory: (storyId: string, patch: Partial<import("@/types").BacklogStory>) => void;
  splitStory: (storyId: string, newStories: import("@/types").BacklogStory[]) => void;
  deleteStory: (storyId: string) => void;
  clearBacklog: () => void;

  // Solution Actions
  setSelectedProblem: (problem: ResearchProblem | null) => void;
  getSelectedProblem: () => ResearchProblem | null;
  setSolutionState: (state: SolutionState) => void;
  getSolutionState: () => SolutionState | undefined;
  setProductSpec: (spec: ProductSpec) => void;
  getProductSpec: () => ProductSpec | undefined;
  
  // UI Actions
  toggleSidebar: () => void;
  toggleDocumentPanel: () => void;
  setLoading: (loading: boolean) => void;
}

const createInitialDocument = (projectName: string): Document => ({
  id: generateId(),
  projectName,
  createdAt: new Date(),
  updatedAt: new Date(),
  sections: [
    { id: generateId(), phase: "ideation", title: "Target Audience", content: [], order: 1 },
    { id: generateId(), phase: "ideation", title: "Core Problem", content: [], order: 2 },
    { id: generateId(), phase: "ideation", title: "Solution Concept", content: [], order: 3 },
    { id: generateId(), phase: "ideation", title: "Market Context", content: [], order: 4 },
    { id: generateId(), phase: "research", title: "Research Report", content: [], order: 5 },
    { id: generateId(), phase: "research", title: "Communities", content: [], order: 6 },
    { id: generateId(), phase: "research", title: "Validation Level", content: [], order: 7 },
    { id: generateId(), phase: "solution", title: "Product Spec", content: [], order: 8 },
    { id: generateId(), phase: "solution", title: "Key Decisions", content: [], order: 9 },
    { id: generateId(), phase: "solution", title: "Next Steps", content: [], order: 10 },
  ],
});

// Helper to serialize dates for storage
const serializeProject = (project: Project): Project => ({
  ...project,
  createdAt: new Date(project.createdAt),
  updatedAt: new Date(project.updatedAt),
  document: {
    ...project.document,
    createdAt: new Date(project.document.createdAt),
    updatedAt: new Date(project.document.updatedAt),
  },
  messages: project.messages.map(m => ({
    ...m,
    timestamp: new Date(m.timestamp),
  })),
});

export const useProjectStore = create<ProjectState>()(
  persist(
    (set, get) => ({
      // Initial state
      projects: [],
      currentProjectId: null,
      isLoading: false,
      isSidebarCollapsed: false,
      isDocumentPanelCollapsed: false,
      welcomeSent: false,
      topic: "",
      selectedProblem: null,
      userAgentCatalog: [],

      // Get current project
      getCurrentProject: () => {
        const { projects, currentProjectId } = get();
        if (!currentProjectId) return null;
        const project = projects.find(p => p.id === currentProjectId);
        return project ? serializeProject(project) : null;
      },

      // Create a new project
      createProject: (name) => {
        const initialPhase: Phase = "ideation";
        
        const newProject: Project = {
          id: generateId(),
          name,
          currentPhase: initialPhase,
          phases: {
            ideation: "current",
            research: "locked",
            solution: "locked",
          },
          document: createInitialDocument(name),
          messages: [],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        
        set(state => ({ 
          projects: [newProject, ...state.projects],
          currentProjectId: newProject.id,
          welcomeSent: false, 
          topic: "" 
        }));

        return newProject.id;
      },

      // Load an existing project
      loadProject: (projectId) => {
        const project = get().projects.find(p => p.id === projectId);
        if (project) {
          set({ 
            currentProjectId: projectId, 
            welcomeSent: project.messages.length > 0,
            topic: project.name
          });
        }
      },

      // Delete a project
      deleteProject: (projectId) => {
        set(state => ({
          projects: state.projects.filter(p => p.id !== projectId),
          currentProjectId: state.currentProjectId === projectId ? null : state.currentProjectId,
        }));
      },

      setTopic: (topic) => set({ topic }),

      sendWelcomeMessage: async () => {
        const { welcomeSent, getCurrentProject, setLoading, topic } = get();
        const project = getCurrentProject();
        if (welcomeSent || !project) return;

        set({ welcomeSent: true });
        setLoading(true);

        try {
          const res = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
              messages: [],
              topic: topic || project.name
            }),
          });

          if (!res.ok) throw new Error("LLM welcome failed");
          const data = await res.json();

          get().addMessage("assistant", data.message);
        } catch (err) {
          get().addMessage("assistant", "Hey! I'm here to help you discover real user problems. What topic or industry are you interested in exploring?");
        } finally {
          setLoading(false);
        }
      },

      setPhase: (phase) => {
        const { currentProjectId, projects } = get();
        if (!currentProjectId) return;

        set(state => ({
          projects: state.projects.map(p => {
            if (p.id !== currentProjectId) return p;
            
            const phases = { ...p.phases };
            if (phase === "research") {
              phases.ideation = "completed";
              phases.research = "current";
            } else if (phase === "solution") {
              phases.ideation = "completed";
              phases.research = "completed";
              phases.solution = "current";
            }

            return {
              ...p,
              phases,
              currentPhase: phase,
              updatedAt: new Date(),
            };
          }),
          // Don't reset welcomeSent - we don't want auto-messages when changing phases
        }));
      },

      completePhase: (phase) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;

        set(state => ({
          projects: state.projects.map(p => {
            if (p.id !== currentProjectId) return p;
            
            const phases = { ...p.phases };
            phases[phase] = "completed";

            if (phase === "ideation") {
              phases.research = "current";
            } else if (phase === "research") {
              phases.solution = "current";
            }

            return {
              ...p,
              phases,
              currentPhase: phase === "ideation" ? "research" : phase === "research" ? "solution" : phase,
              updatedAt: new Date(),
            };
          }),
        }));
      },

      addMessage: (role, content, metadata) => {
        const { currentProjectId, getCurrentProject } = get();
        const project = getCurrentProject();
        if (!currentProjectId || !project) return;

        const message: Message = {
          id: generateId(),
          role,
          content,
          timestamp: new Date(),
          phase: project.currentPhase,
          metadata,
        };

        set(state => ({
          projects: state.projects.map(p => 
            p.id === currentProjectId 
              ? { ...p, messages: [...p.messages, message], updatedAt: new Date() }
              : p
          ),
        }));
      },

      processUserMessage: async (content: string) => {
        const { getCurrentProject, addMessage, setLoading, topic, updateDocumentByTitle } = get();
        const project = getCurrentProject();
        if (!project) return;

        addMessage("user", content);
        setLoading(true);

        // Extract topic from first user message if not set
        if (!topic && project.messages.length === 1) {
          set({ topic: content });
        }

        try {
          const currentProject = get().getCurrentProject();
          if (!currentProject) return;

          // Get research context
          const { getResearchReport, getSelectedProblem, getSolutionState, setSolutionState, setProductSpec } = get();
          const selectedProblem = getSelectedProblem();
          const researchReport = getResearchReport();

          // Use specialized API for solution phase
          if (currentProject.currentPhase === "solution") {
            // Get only solution phase messages for context
            const solutionMessages = currentProject.messages
              .filter(m => m.phase === "solution")
              .map((m) => ({
                role: m.role as "user" | "assistant",
                content: m.content,
              }));

            // Build FULL research context for solution API - include everything!
            const researchContext = {
              selectedProblem: selectedProblem ? {
                problem: selectedProblem.problem,
                intensity: selectedProblem.intensity,
                evidence: selectedProblem.evidence,
                quote: selectedProblem.quote,
                solutions: selectedProblem.solutions,
                mentions: selectedProblem.mentions,
              } : undefined,
              researchReport: researchReport ? {
                title: researchReport.title || get().topic || "",
                fullReport: researchReport.report, // The complete Markdown report
                topProblems: researchReport.topProblems || [],
                insights: researchReport.insights || [],
                agents: researchReport.agents?.map(a => ({
                  name: a.name,
                  sourcesCount: a.sourcesCount,
                  analysis: a.analysis,
                })) || [],
                stats: researchReport.stats,
              } : undefined,
            };

            // Get current solution state
            const currentSolutionState = getSolutionState();

            const res = await fetch("/api/solution/analyze", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                messages: solutionMessages,
                currentState: currentSolutionState || null,
                researchContext,
              }),
            });

            if (!res.ok) throw new Error("Solution analysis failed");
            const data = await res.json();

            addMessage("assistant", data.message);

            // Update solution state
            if (data.state) {
              setSolutionState(data.state);
            }

            // Save product spec if complete
            if (data.analysis?.isAllComplete && data.analysis?.productSpec) {
              setProductSpec(data.analysis.productSpec);
              
              // Also save to document
              updateDocumentByTitle("Product Spec", [{
                id: Math.random().toString(36).slice(2),
                type: "text",
                value: JSON.stringify(data.analysis.productSpec, null, 2)
              }]);
            }

          } else {
            // Use standard chat API for other phases
            const conversationMessages = currentProject.messages.map((m) => ({
              role: m.role as "user" | "assistant",
              content: m.content,
            }));

            // Build research report summary for API
            const researchReportForApi = researchReport ? {
              title: researchReport.title || get().topic || "",
              topProblems: researchReport.topProblems || [],
              insights: researchReport.insights || [],
            } : undefined;

            const res = await fetch("/api/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ 
                messages: conversationMessages,
                topic: get().topic || content,
                phase: currentProject.currentPhase,
                selectedProblem: selectedProblem || undefined,
                researchReport: researchReportForApi,
              }),
            });

            if (!res.ok) throw new Error("LLM message failed");
            const data = await res.json();

            // Defensive guard: don't append an assistant message that's
            // exactly identical to the previous one (defends against LLM
            // returning the same canned text on repeat turns in research
            // phase before research data is available).
            const prev = currentProject.messages.filter(m => m.role === "assistant").slice(-1)[0];
            const isExactDuplicate = prev && typeof data.message === "string" && prev.content.trim() === data.message.trim();
            if (!isExactDuplicate) {
              addMessage("assistant", data.message);
            }

            // Auto-update document if documentUpdates are returned
            if (data.documentUpdates && Array.isArray(data.documentUpdates)) {
              data.documentUpdates.forEach((update: { title: string; content: DocumentContent[] }) => {
                updateDocumentByTitle(update.title, update.content);
              });
            }

            // Handle phase transition
            if (data.nextPhase === "research") {
              const { setPhase } = get();
              setPhase("research");
            }
          }

        } catch (err) {
          console.error("Process message error:", err);
          addMessage("assistant", "I had trouble processing that. Could you rephrase?");
        } finally {
          setLoading(false);
        }
      },

      updateDocument: (sectionId, content) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;

        set(state => ({
          projects: state.projects.map(p => {
            if (p.id !== currentProjectId) return p;
            
            const sections = p.document.sections.map((section) =>
              section.id === sectionId ? { ...section, content } : section
            );

            return {
              ...p,
              document: { ...p.document, sections, updatedAt: new Date() },
              updatedAt: new Date(),
            };
          }),
        }));
      },

      updateDocumentByTitle: (title, content) => {
        const { currentProjectId, getCurrentProject } = get();
        const project = getCurrentProject();
        if (!currentProjectId || !project) return;

        // Find section by title (case insensitive partial match)
        const section = project.document.sections.find(
          s => s.title.toLowerCase().includes(title.toLowerCase()) ||
               title.toLowerCase().includes(s.title.toLowerCase())
        );

        if (section) {
          set(state => ({
            projects: state.projects.map(p => {
              if (p.id !== currentProjectId) return p;

              const sections = p.document.sections.map((s) =>
                s.id === section.id
                  ? { ...s, content: [...s.content, ...content] }
                  : s
              );

              return {
                ...p,
                document: { ...p.document, sections, updatedAt: new Date() },
                updatedAt: new Date(),
              };
            }),
          }));
          return;
        }

        // Auto-create missing section under the current phase
        const newSection: DocumentSection = {
          id: generateId(),
          phase: project.currentPhase,
          title,
          content: [...content],
          order: project.document.sections.length + 1,
        };
        set(state => ({
          projects: state.projects.map(p => {
            if (p.id !== currentProjectId) return p;
            return {
              ...p,
              document: {
                ...p.document,
                sections: [...p.document.sections, newSection],
                updatedAt: new Date(),
              },
              updatedAt: new Date(),
            };
          }),
        }));
      },

      addDocumentSection: (phase, title) => {
        const { currentProjectId, getCurrentProject } = get();
        const project = getCurrentProject();
        if (!currentProjectId || !project) return "";

        const newSection: DocumentSection = {
          id: generateId(),
          phase,
          title,
          content: [],
          order: project.document.sections.length + 1,
        };

        set(state => ({
          projects: state.projects.map(p => {
            if (p.id !== currentProjectId) return p;
            
            return {
              ...p,
              document: {
                ...p.document,
                sections: [...p.document.sections, newSection],
                updatedAt: new Date(),
              },
              updatedAt: new Date(),
            };
          }),
        }));

        return newSection.id;
      },

      // Research report persistence
      setResearchReport: (report) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;

        set(state => ({
          projects: state.projects.map(p => 
            p.id === currentProjectId 
              ? { ...p, researchReport: report, updatedAt: new Date() }
              : p
          ),
        }));
      },

      getResearchReport: () => {
        const project = get().getCurrentProject();
        return project?.researchReport;
      },

      createResearchRun: (run) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            const runs = p.researchRuns ?? [];
            return {
              ...p,
              researchRuns: [run, ...runs],
              updatedAt: new Date(),
            };
          }),
        }));
      },

      updateResearchRun: (runId, patch) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            const runs = (p.researchRuns ?? []).map((r) =>
              r.id === runId ? { ...r, ...patch } : r,
            );
            const latest = runs[0];
            return {
              ...p,
              researchRuns: runs,
              researchReport: latest?.report ?? p.researchReport,
              updatedAt: new Date(),
            };
          }),
        }));
      },

      getResearchRuns: () => {
        const proj = get().getCurrentProject();
        return proj?.researchRuns ?? [];
      },

      getLatestRun: () => {
        const proj = get().getCurrentProject();
        const runs = proj?.researchRuns ?? [];
        return runs.length > 0 ? runs[0] : null;
      },

      saveUserAgent: (agent) => {
        set((state) => {
          const existing = state.userAgentCatalog ?? [];
          const idx = existing.findIndex((a) => a.id === agent.id);
          const next =
            idx >= 0
              ? existing.map((a, i) => (i === idx ? agent : a))
              : [...existing, agent];
          return { userAgentCatalog: next };
        });
      },

      deleteUserAgent: (id) => {
        set((state) => ({
          userAgentCatalog: (state.userAgentCatalog ?? []).filter(
            (a) => a.id !== id,
          ),
        }));
      },

      getUserAgentCatalog: () => get().userAgentCatalog ?? [],

      wrapLegacyRunIfNeeded: () => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            if (p.researchRuns && p.researchRuns.length > 0) return p;
            if (!p.researchReport) return p;
            const legacyRun: import("@/types").ResearchRun = {
              id: `legacy_${p.id}`,
              projectId: p.id,
              topic: p.name,
              mode: "deep",
              status: "done",
              agents: [],
              report: p.researchReport,
              estimatedCostUsd: 0,
              createdAt: (p.researchReport.completedAt ?? p.createdAt).toString(),
              completedAt: p.researchReport.completedAt?.toString(),
            };
            return { ...p, researchRuns: [legacyRun] };
          }),
        }));
      },

      setBrief: (brief) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === currentProjectId
              ? { ...p, brief, updatedAt: new Date() }
              : p,
          ),
        }));
      },

      getBrief: () => {
        const project = get().getCurrentProject();
        return project?.brief;
      },

      clearBrief: () => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            const { brief, ...rest } = p;
            void brief;
            return { ...rest, updatedAt: new Date() };
          }),
        }));
      },

      setBacklog: (backlog) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === currentProjectId
              ? { ...p, backlog, updatedAt: new Date() }
              : p,
          ),
        }));
      },

      getBacklog: () => get().getCurrentProject()?.backlog,

      updateStory: (storyId, patch) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId || !p.backlog) return p;
            return {
              ...p,
              backlog: {
                ...p.backlog,
                stories: p.backlog.stories.map((s) =>
                  s.id === storyId ? { ...s, ...patch } : s,
                ),
              },
              updatedAt: new Date(),
            };
          }),
        }));
      },

      splitStory: (storyId, newStories) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId || !p.backlog) return p;
            const idx = p.backlog.stories.findIndex((s) => s.id === storyId);
            if (idx < 0) return p;
            const before = p.backlog.stories.slice(0, idx);
            const after = p.backlog.stories.slice(idx + 1);
            return {
              ...p,
              backlog: {
                ...p.backlog,
                stories: [...before, ...newStories, ...after],
              },
              updatedAt: new Date(),
            };
          }),
        }));
      },

      deleteStory: (storyId) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId || !p.backlog) return p;
            return {
              ...p,
              backlog: {
                ...p.backlog,
                stories: p.backlog.stories.filter((s) => s.id !== storyId),
              },
              updatedAt: new Date(),
            };
          }),
        }));
      },

      clearBacklog: () => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            const { backlog, ...rest } = p;
            void backlog;
            return { ...rest, updatedAt: new Date() };
          }),
        }));
      },

      setSelectedProblem: (problem) => set({ selectedProblem: problem }),
      
      getSelectedProblem: () => get().selectedProblem,

      // Solution state management
      setSolutionState: (state) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;

        set(s => ({
          projects: s.projects.map(p => 
            p.id === currentProjectId 
              ? { ...p, solutionState: state, updatedAt: new Date() }
              : p
          ),
        }));
      },

      getSolutionState: () => {
        const project = get().getCurrentProject();
        return project?.solutionState;
      },

      setProductSpec: (spec) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;

        set(s => ({
          projects: s.projects.map(p => 
            p.id === currentProjectId 
              ? { ...p, productSpec: spec, updatedAt: new Date() }
              : p
          ),
        }));
      },

      getProductSpec: () => {
        const project = get().getCurrentProject();
        return project?.productSpec;
      },

      toggleSidebar: () => set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),
      toggleDocumentPanel: () => set((state) => ({ isDocumentPanelCollapsed: !state.isDocumentPanelCollapsed })),
      setLoading: (loading) => set({ isLoading: loading }),
    }),
    {
      name: "iceberg-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        projects: state.projects,
        currentProjectId: state.currentProjectId,
        isSidebarCollapsed: state.isSidebarCollapsed,
        isDocumentPanelCollapsed: state.isDocumentPanelCollapsed,
        userAgentCatalog: state.userAgentCatalog,
      }),
    }
  )
);

// Legacy alias for backward compatibility
export const initProject = (name: string) => {
  return useProjectStore.getState().createProject(name);
};
