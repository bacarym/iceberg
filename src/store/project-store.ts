"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  resolveAppModelIdStrict,
  type AppModelId,
} from "@/lib/llm/models";
import {
  messagesToApiPayload,
  type ChatRetryDraft,
  type MessageAttachment,
} from "@/lib/chat-images";
import { generateId } from "@/lib/utils";
import { productSpecToDocumentText } from "@/lib/format-document-content";
import { getInitialDiscoveryRequest, shouldRejectIdeationWelcome } from "@/lib/ideation-welcome";
import { isDiscoveryState, normalizeDiscoveryState } from "@/lib/discovery";
import type { DiscoveryState } from "@/types";
import type { Project, Phase, Message, Document, DocumentSection, DocumentContent, ResearchReport, ResearchProblem, SolutionState, ProductSpec, AgentDefinition } from "@/types";

type ChatErrorKind = "welcome" | "message";

interface ProjectChatError {
  message: string;
  kind: ChatErrorKind;
  failedMessageId: string | null;
}

interface ProjectState {
  // Multi-project support
  projects: Project[];
  currentProjectId: string | null;
  
  // UI State
  isLoading: boolean;
  loadingProjectIds: string[];
  chatErrorsByProject: Record<string, ProjectChatError>;
  welcomeAttemptedProjectIds: string[];
  welcomePendingProjectIds: string[];
  isSidebarCollapsed: boolean;
  isDocumentPanelCollapsed: boolean;
  openDocumentSectionTitle: string | null;
  welcomeSent: boolean;
  topic: string;
  selectedProblem: ResearchProblem | null; // Problem selected for ideation

  // Research v2 M3 — user-saved custom agents (persisted)
  userAgentCatalog: AgentDefinition[];

  // Computed
  getCurrentProject: () => Project | null;

  // Project Actions
  createProject: (name: string, modelId?: AppModelId, options?: { isPlaceholder?: boolean }) => string;
  importProject: (project: Project) => string;
  setProjectModel: (modelId: AppModelId) => void;
  getProjectModel: () => AppModelId;
  loadProject: (projectId: string) => void;
  deleteProject: (projectId: string) => void;
  
  // Phase Actions
  setPhase: (phase: Phase) => void;
  setTopic: (topic: string) => void;
  setDiscoveryForProject: (projectId: string, discovery: DiscoveryState) => void;
  completePhase: (phase: Phase) => void;
  
  // Message Actions
  addMessage: (role: Message["role"], content: string, metadata?: Message["metadata"]) => void;
  addMessageToProject: (projectId: string, role: Message["role"], content: string, metadata?: Message["metadata"]) => void;
  processUserMessage: (content: string, attachments?: MessageAttachment[]) => Promise<void>;
  startDiscovery: () => Promise<void>;
  sendWelcomeMessage: () => Promise<void>;
  retryWelcomeMessage: () => Promise<void>;
  prepareChatRetry: () => ChatRetryDraft | null;
  
  // Document Actions
  updateDocument: (sectionId: string, content: DocumentSection["content"]) => void;
  updateDocumentByTitle: (title: string, content: DocumentContent[]) => void;
  updateDocumentByTitleForProject: (projectId: string, title: string, content: DocumentContent[]) => void;
  addDocumentSection: (phase: Phase, title: string) => string;
  clearDocumentContent: () => void;
  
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
  setBriefForProject: (projectId: string, brief: import("@/types").Brief) => void;
  getBrief: () => import("@/types").Brief | undefined;
  clearBrief: () => void;

  // Backlog Actions (Solution finalization — Scoping)
  setBacklog: (backlog: import("@/types").Backlog) => void;
  setBacklogForProject: (projectId: string, backlog: import("@/types").Backlog) => void;
  getBacklog: () => import("@/types").Backlog | undefined;
  updateStory: (storyId: string, patch: Partial<import("@/types").BacklogStory>) => void;
  splitStory: (storyId: string, newStories: import("@/types").BacklogStory[]) => void;
  deleteStory: (storyId: string) => void;
  clearBacklog: () => void;

  // Solution Actions
  setSelectedProblem: (problem: ResearchProblem | null) => void;
  getSelectedProblem: () => ResearchProblem | null;
  setSolutionState: (state: SolutionState) => void;
  setSolutionStateForProject: (projectId: string, state: SolutionState) => void;
  getSolutionState: () => SolutionState | undefined;
  setProductSpec: (spec: ProductSpec) => void;
  setProductSpecForProject: (projectId: string, spec: ProductSpec) => void;
  getProductSpec: () => ProductSpec | undefined;
  
  // UI Actions
  toggleSidebar: () => void;
  toggleDocumentPanel: () => void;
  openDocumentSection: (title: string | null) => void;
  setLoading: (loading: boolean, projectId?: string) => void;
  getChatErrorForProject: (projectId?: string) => ProjectChatError | null;
  clearChatError: (projectId?: string) => void;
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

const CHAT_ERROR_MESSAGE =
  "I couldn't finish that answer. Retry to try again.";

async function requestWelcomeMessage(
  project: Project,
  topic: string,
): Promise<string> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: [],
      topic: topic || project.name,
      modelId: resolveAppModelIdStrict(project.modelId),
    }),
  });

  if (!res.ok) throw new Error("LLM welcome failed");
  const data = (await res.json()) as { message: string };
  return data.message;
}

// Helper to serialize dates for storage
const serializeProject = (project: Project): Project => ({
  ...project,
  discovery: normalizeDiscoveryState(project.discovery),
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

function canSendIdeationWelcome(project: Project): boolean {
  return project.currentPhase === "ideation" && project.messages.length === 0;
}

function createProjectMessage(
  role: Message["role"],
  content: string,
  phase: Phase,
  metadata?: Message["metadata"],
  attachments?: Message["attachments"],
): Message {
  return {
    id: generateId(),
    role,
    content,
    timestamp: new Date(),
    phase,
    metadata,
    ...(attachments?.length ? { attachments } : {}),
  };
}

function appendDocumentContent(
  project: Project,
  title: string,
  content: DocumentContent[],
): Project {
  const now = new Date();
  const matchingSection = project.document.sections.find(
    (section) =>
      section.title.toLowerCase().includes(title.toLowerCase()) ||
      title.toLowerCase().includes(section.title.toLowerCase()),
  );
  const sections = matchingSection
    ? project.document.sections.map((section) =>
        section.id === matchingSection.id
          ? { ...section, content: [...section.content, ...content] }
          : section,
      )
    : [
        ...project.document.sections,
        {
          id: generateId(),
          phase: project.currentPhase,
          title,
          content: [...content],
          order: project.document.sections.length + 1,
        } satisfies DocumentSection,
      ];

  return {
    ...project,
    document: { ...project.document, sections, updatedAt: now },
    updatedAt: now,
  };
}

function applyDocumentUpdates(
  project: Project,
  updates: unknown,
): { project: Project; openedTitle: string | null } {
  if (!Array.isArray(updates)) {
    return { project, openedTitle: null };
  }

  let openedTitle: string | null = null;
  const nextProject = updates.reduce((updatedProject: Project, update) => {
    if (!update || typeof update !== "object") return updatedProject;
    const candidate = update as {
      title?: unknown;
      content?: unknown;
    };
    const title = typeof candidate.title === "string" ? candidate.title.trim() : "";
    if (!title || !Array.isArray(candidate.content) || candidate.content.length === 0) {
      return updatedProject;
    }
    if (!openedTitle) openedTitle = title;
    return appendDocumentContent(
      updatedProject,
      title,
      candidate.content as DocumentContent[],
    );
  }, project);

  return { project: nextProject, openedTitle };
}

function moveProjectToPhase(project: Project, phase: Phase): Project {
  const phases = { ...project.phases };
  if (phase === "ideation") {
    phases.ideation = "current";
    phases.research = "locked";
    phases.solution = "locked";
  } else if (phase === "research") {
    phases.ideation = "completed";
    phases.research = "current";
  } else if (phase === "solution") {
    phases.ideation = "completed";
    phases.research = "completed";
    phases.solution = "current";
  }
  return {
    ...project,
    phases,
    currentPhase: phase,
    updatedAt: new Date(),
  };
}

function withoutProjectKey<T>(
  entries: Record<string, T>,
  projectId: string,
): Record<string, T> {
  const { [projectId]: removed, ...remaining } = entries;
  void removed;
  return remaining;
}

export const useProjectStore = create<ProjectState>()(
  persist(
    (set, get) => ({
      // Initial state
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

      // Get current project
      getCurrentProject: () => {
        const { projects, currentProjectId } = get();
        if (!currentProjectId) return null;
        const project = projects.find(p => p.id === currentProjectId);
        return project ? serializeProject(project) : null;
      },

      // Create a new project
      createProject: (name, modelId, options) => {
        const initialPhase: Phase = "ideation";
        
        const newProject: Project = {
          id: generateId(),
          name,
          isPlaceholder: options?.isPlaceholder ?? false,
          modelId: resolveAppModelIdStrict(modelId),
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
          isLoading: state.loadingProjectIds.includes(newProject.id),
          welcomeSent: false,
          topic: "",
        }));

        return newProject.id;
      },

      importProject: (incoming) => {
        const project = serializeProject(incoming);
        const hasMessages = project.messages.length > 0;

        set((state) => {
          const exists = state.projects.some((candidate) => candidate.id === project.id);
          return {
            projects: exists
              ? state.projects.map((candidate) =>
                  candidate.id === project.id ? project : candidate,
                )
              : [project, ...state.projects],
            currentProjectId: project.id,
            welcomeSent: hasMessages,
            topic: project.name,
            welcomeAttemptedProjectIds: hasMessages
              ? Array.from(new Set([...state.welcomeAttemptedProjectIds, project.id]))
              : state.welcomeAttemptedProjectIds,
          };
        });

        return project.id;
      },

      setProjectModel: (modelId) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;

        set((state) => ({
          projects: state.projects.map((project) =>
            project.id === currentProjectId
              ? { ...project, modelId, updatedAt: new Date() }
              : project,
          ),
        }));
      },

      getProjectModel: () => {
        const project = get().getCurrentProject();
        return resolveAppModelIdStrict(project?.modelId);
      },

      // Load an existing project
      loadProject: (projectId) => {
        set((state) => {
          const project = state.projects.find((candidate) => candidate.id === projectId);
          if (!project) return state;
          return {
            currentProjectId: projectId,
            isLoading: state.loadingProjectIds.includes(projectId),
            welcomeSent:
              state.welcomeAttemptedProjectIds.includes(projectId) ||
              project.messages.length > 0,
            topic: project.name,
          };
        });
      },

      // Delete a project
      deleteProject: (projectId) => {
        set(state => {
          const currentProjectId =
            state.currentProjectId === projectId
              ? null
              : state.currentProjectId;
          const loadingProjectIds = state.loadingProjectIds.filter(
            (pendingProjectId) => pendingProjectId !== projectId,
          );
          const welcomeAttemptedProjectIds =
            state.welcomeAttemptedProjectIds.filter(
              (attemptedProjectId) => attemptedProjectId !== projectId,
            );
          const welcomePendingProjectIds =
            state.welcomePendingProjectIds.filter(
              (pendingProjectId) => pendingProjectId !== projectId,
            );
          return {
            projects: state.projects.filter(p => p.id !== projectId),
            currentProjectId,
            loadingProjectIds,
            welcomeAttemptedProjectIds,
            welcomePendingProjectIds,
            chatErrorsByProject: withoutProjectKey(
              state.chatErrorsByProject,
              projectId,
            ),
            isLoading:
              currentProjectId !== null &&
              loadingProjectIds.includes(currentProjectId),
          };
        });
      },

      setTopic: (topic) => set({ topic }),

      setDiscoveryForProject: (projectId, discovery) => {
        if (!isDiscoveryState(discovery)) return;
        set((state) => ({
          projects: state.projects.map((project) => project.id === projectId
            ? { ...project, discovery, updatedAt: new Date() }
            : project),
        }));
      },

      startDiscovery: async () => {
        const state = get();
        const project = state.getCurrentProject();
        if (!project || project.initialRequestSent || state.loadingProjectIds.includes(project.id)) return;
        const request = getInitialDiscoveryRequest(project);
        if (!request) {
          await state.sendWelcomeMessage();
          return;
        }
        // Persist before starting so reloads, duplicate effects and manual retries
        // cannot submit the same initial request again.
        set((current) => ({
          welcomeSent: true,
          projects: current.projects.map((candidate) => candidate.id === project.id
            ? { ...candidate, initialRequestSent: true, updatedAt: new Date() }
            : candidate),
        }));
        await get().processUserMessage(request);
      },

      sendWelcomeMessage: async () => {
        const { getCurrentProject, setLoading, topic } = get();
        const project = getCurrentProject();
        if (
          !project ||
          !canSendIdeationWelcome(project) ||
          get().welcomeAttemptedProjectIds.includes(project.id) ||
          get().welcomePendingProjectIds.includes(project.id) ||
          get().loadingProjectIds.includes(project.id)
        ) {
          return;
        }
        const requestProjectId = project.id;
        const requestTopic = topic;

        set((state) => ({
          welcomeSent: true,
          welcomeAttemptedProjectIds: Array.from(
            new Set([
              ...state.welcomeAttemptedProjectIds,
              requestProjectId,
            ]),
          ),
          welcomePendingProjectIds: Array.from(
            new Set([...state.welcomePendingProjectIds, requestProjectId]),
          ),
          chatErrorsByProject: withoutProjectKey(
            state.chatErrorsByProject,
            requestProjectId,
          ),
        }));
        setLoading(true, requestProjectId);

        try {
          const message = await requestWelcomeMessage(project, requestTopic);
          get().addMessageToProject(
            requestProjectId,
            "assistant",
            message,
          );
          set((state) => ({
            chatErrorsByProject: withoutProjectKey(
              state.chatErrorsByProject,
              requestProjectId,
            ),
          }));
        } catch {
          set((state) => ({
            chatErrorsByProject: {
              ...state.chatErrorsByProject,
              [requestProjectId]: {
                message: CHAT_ERROR_MESSAGE,
                kind: "welcome",
                failedMessageId: null,
              },
            },
          }));
        } finally {
          set((state) => ({
            welcomePendingProjectIds:
              state.welcomePendingProjectIds.filter(
                (projectId) => projectId !== requestProjectId,
              ),
          }));
          setLoading(false, requestProjectId);
        }
      },

      retryWelcomeMessage: async () => {
        const { getCurrentProject, setLoading, topic } = get();
        const project = getCurrentProject();
        const projectError = project
          ? get().chatErrorsByProject[project.id]
          : undefined;
        if (
          !project ||
          !canSendIdeationWelcome(project) ||
          projectError?.kind !== "welcome" ||
          get().welcomePendingProjectIds.includes(project.id) ||
          get().loadingProjectIds.includes(project.id)
        ) {
          return;
        }
        const requestProjectId = project.id;
        const requestTopic = topic;

        set((state) => ({
          welcomeSent: true,
          welcomePendingProjectIds: Array.from(
            new Set([...state.welcomePendingProjectIds, requestProjectId]),
          ),
          chatErrorsByProject: withoutProjectKey(
            state.chatErrorsByProject,
            requestProjectId,
          ),
        }));
        setLoading(true, requestProjectId);

        try {
          const message = await requestWelcomeMessage(project, requestTopic);
          get().addMessageToProject(
            requestProjectId,
            "assistant",
            message,
          );
        } catch {
          set((state) => ({
            chatErrorsByProject: {
              ...state.chatErrorsByProject,
              [requestProjectId]: {
                message: CHAT_ERROR_MESSAGE,
                kind: "welcome",
                failedMessageId: null,
              },
            },
          }));
        } finally {
          set((state) => ({
            welcomePendingProjectIds:
              state.welcomePendingProjectIds.filter(
                (projectId) => projectId !== requestProjectId,
              ),
          }));
          setLoading(false, requestProjectId);
        }
      },

      setPhase: (phase) => {
        const { currentProjectId } = get();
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
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        get().addMessageToProject(
          currentProjectId,
          role,
          content,
          metadata,
        );
      },

      addMessageToProject: (projectId, role, content, metadata) => {
        set((state) => ({
          projects: state.projects.map((project) => {
            if (project.id !== projectId) return project;
            if (shouldRejectIdeationWelcome(project, role, content)) {
              return project;
            }
            const message = createProjectMessage(
              role,
              content,
              project.currentPhase,
              metadata,
            );
            return {
              ...project,
              messages: [...project.messages, message],
              updatedAt: new Date(),
            };
          }),
        }));
      },

      prepareChatRetry: () => {
        const { currentProjectId, projects, chatErrorsByProject } = get();
        const projectError = currentProjectId
          ? chatErrorsByProject[currentProjectId]
          : undefined;
        if (
          !currentProjectId ||
          projectError?.kind !== "message"
        ) {
          return null;
        }

        const currentProject = projects.find(
          (project) => project.id === currentProjectId,
        );
        const failedMessage = currentProject?.messages.find(
          (message) => message.id === projectError.failedMessageId,
        );
        if (
          !currentProject ||
          failedMessage?.role !== "user" ||
          failedMessage.id !== projectError.failedMessageId
        ) {
          set((state) => ({
            chatErrorsByProject: withoutProjectKey(
              state.chatErrorsByProject,
              currentProjectId,
            ),
          }));
          return null;
        }

        set((state) => ({
          chatErrorsByProject: withoutProjectKey(
            state.chatErrorsByProject,
            currentProjectId,
          ),
          projects: state.projects.map((project) =>
            project.id === currentProject.id
              ? {
                  ...project,
                  messages: project.messages.filter(
                    (message) => message.id !== failedMessage.id,
                  ),
                  updatedAt: new Date(),
                }
              : project,
          ),
        }));
        return {
          content: failedMessage.content,
          ...(failedMessage.attachments?.length
            ? { attachments: failedMessage.attachments }
            : {}),
        };
      },

      processUserMessage: async (content: string, attachments?: MessageAttachment[]) => {
        const requestState = get();
        const project = requestState.getCurrentProject();
        if (
          !project ||
          requestState.loadingProjectIds.includes(project.id)
        ) {
          return;
        }
        if (!content.trim() && !attachments?.length) {
          return;
        }

        const requestProjectId = project.id;
        const requestPhase = project.currentPhase;
        const requestTopic = requestState.topic || content;
        const selectedProblem = requestState.selectedProblem;
        const researchReport = project.researchReport;
        const userMessage = createProjectMessage(
          "user",
          content,
          requestPhase,
          undefined,
          attachments,
        );
        const requestProject = {
          ...project,
          messages: [...project.messages, userMessage],
        };

        set((state) => ({
          projects: state.projects.map((candidate) =>
            candidate.id === requestProjectId
              ? {
                  ...candidate,
                  messages: [...candidate.messages, userMessage],
                  updatedAt: new Date(),
                }
              : candidate,
          ),
          ...(!requestState.topic && project.messages.length === 1
            ? { topic: content }
            : {}),
          chatErrorsByProject: withoutProjectKey(
            state.chatErrorsByProject,
            requestProjectId,
          ),
        }));
        requestState.setLoading(true, requestProjectId);

        try {
          const requestModelId = resolveAppModelIdStrict(project.modelId);
          if (requestPhase === "solution") {
            const solutionOnly = requestProject.messages.filter(
              (message) => message.phase === "solution",
            );
            const followUp =
              project.solutionState?.isComplete === true ||
              Boolean(project.productSpec) ||
              Boolean(project.brief?.markdown);
            const recentSolution = followUp
              ? solutionOnly.slice(-16).map((message, index, all) =>
                  index === all.length - 1
                    ? message
                    : { ...message, attachments: undefined },
                )
              : solutionOnly;
            const solutionMessages = await messagesToApiPayload(
              recentSolution.filter(
                (message) =>
                  message.content.trim().length > 0 ||
                  Boolean(message.attachments?.length),
              ),
            );
            const researchContext = {
              selectedProblem: selectedProblem
                ? {
                    problem: selectedProblem.problem,
                    intensity: selectedProblem.intensity,
                    evidence: selectedProblem.evidence,
                    quote: selectedProblem.quote,
                    solutions: selectedProblem.solutions,
                    mentions: selectedProblem.mentions,
                  }
                : undefined,
              researchReport: researchReport
                ? {
                    title: researchReport.title || requestTopic,
                    fullReport: researchReport.report,
                    topProblems: researchReport.topProblems || [],
                    insights: researchReport.insights || [],
                    agents:
                      researchReport.agents?.map((agent) => ({
                        name: agent.name,
                        sourcesCount: agent.sourcesCount,
                        analysis: agent.analysis,
                      })) || [],
                    stats: researchReport.stats,
                  }
                : undefined,
            };
            const res = await fetch("/api/solution/analyze", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                messages: solutionMessages,
                currentState: project.solutionState || null,
                researchContext,
                modelId: requestModelId,
                ...(project.productSpec
                  ? { productSpec: project.productSpec }
                  : {}),
                ...(project.brief?.markdown
                  ? { briefMarkdown: project.brief.markdown }
                  : {}),
              }),
            });

            if (!res.ok) throw new Error("Solution analysis failed");
            const data = await res.json();
            const assistantMessage = createProjectMessage(
              "assistant",
              data.message,
              requestPhase,
            );
            set((state) => {
              let openedTitle: string | null = null;
              const projects = state.projects.map((candidate) => {
                if (candidate.id !== requestProjectId) return candidate;
                let nextProject: Project = {
                  ...candidate,
                  messages: [...candidate.messages, assistantMessage],
                  ...(data.state ? { solutionState: data.state } : {}),
                  updatedAt: new Date(),
                };
                if (
                  data.analysis?.isAllComplete &&
                  data.analysis?.productSpec
                ) {
                  nextProject = {
                    ...nextProject,
                    productSpec: data.analysis.productSpec,
                  };
                  nextProject = appendDocumentContent(
                    nextProject,
                    "Product Spec",
                    [
                      {
                        id: generateId(),
                        type: "text",
                        value: productSpecToDocumentText(
                          data.analysis.productSpec,
                        ),
                      },
                    ],
                  );
                }
                const saved = applyDocumentUpdates(
                  nextProject,
                  data.documentUpdates,
                );
                nextProject = saved.project;
                openedTitle = saved.openedTitle;
                return nextProject;
              });
              return {
                projects,
                ...(openedTitle
                  ? {
                      openDocumentSectionTitle: openedTitle,
                      isDocumentPanelCollapsed: false,
                    }
                  : {}),
              };
            });
          } else {
            const conversationMessages = await messagesToApiPayload(
              requestProject.messages,
            );
            const researchReportForApi = researchReport
              ? {
                  title: researchReport.title || requestTopic,
                  topProblems: researchReport.topProblems || [],
                  insights: researchReport.insights || [],
                }
              : undefined;
            const res = await fetch("/api/chat", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                messages: conversationMessages,
                topic: requestTopic,
                phase: requestPhase,
                selectedProblem: selectedProblem || undefined,
                researchReport: researchReportForApi,
                discovery: requestProject.discovery,
                researchInProgress: requestProject.researchRuns?.some((run) => run.status === "running") ?? false,
                modelId: requestModelId,
              }),
            });

            if (!res.ok) throw new Error("LLM message failed");
            const data = await res.json();
            if (data.discovery !== undefined && !isDiscoveryState(data.discovery)) {
              throw new Error("Invalid discovery state");
            }
            set((state) => {
              let openedTitle: string | null = null;
              const projects = state.projects.map((candidate) => {
                if (candidate.id !== requestProjectId) return candidate;
                const previousAssistant = candidate.messages
                  .filter((message) => message.role === "assistant")
                  .at(-1);
                const isExactDuplicate =
                  previousAssistant &&
                  typeof data.message === "string" &&
                  previousAssistant.content.trim() === data.message.trim();
                let nextProject = isExactDuplicate
                  ? candidate
                  : {
                      ...candidate,
                      messages: [
                        ...candidate.messages,
                        createProjectMessage(
                          "assistant",
                          data.message,
                          requestPhase,
                        ),
                      ],
                      updatedAt: new Date(),
                    };
                const saved = applyDocumentUpdates(
                  nextProject,
                  data.documentUpdates,
                );
                nextProject = saved.project;
                openedTitle = saved.openedTitle;
                if (data.discovery) {
                  nextProject = { ...nextProject, discovery: data.discovery };
                }
                if (data.nextPhase === "research") {
                  nextProject = moveProjectToPhase(nextProject, "research");
                } else if (data.nextPhase === "ideation" && data.discovery?.stage === "clarifying") {
                  nextProject = moveProjectToPhase(nextProject, "ideation");
                }
                return nextProject;
              });
              return {
                projects,
                ...(openedTitle
                  ? {
                      openDocumentSectionTitle: openedTitle,
                      isDocumentPanelCollapsed: false,
                    }
                  : {}),
              };
            });
          }
          set((state) => ({
            chatErrorsByProject: withoutProjectKey(
              state.chatErrorsByProject,
              requestProjectId,
            ),
          }));
        } catch (err) {
          console.error("Process message error:", err);
          set((state) => ({
            chatErrorsByProject: {
              ...state.chatErrorsByProject,
              [requestProjectId]: {
                message: CHAT_ERROR_MESSAGE,
                kind: "message",
                failedMessageId: userMessage.id,
              },
            },
          }));
        } finally {
          requestState.setLoading(false, requestProjectId);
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
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        get().updateDocumentByTitleForProject(
          currentProjectId,
          title,
          content,
        );
      },

      updateDocumentByTitleForProject: (projectId, title, content) => {
        set((state) => ({
          projects: state.projects.map((project) =>
            project.id === projectId
              ? appendDocumentContent(project, title, content)
              : project,
          ),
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

      clearDocumentContent: () => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;

        set((state) => ({
          projects: state.projects.map((project) => {
            if (project.id !== currentProjectId) return project;
            return {
              ...project,
              document: {
                ...project.document,
                sections: project.document.sections.map((section) => ({
                  ...section,
                  content: [],
                })),
                updatedAt: new Date(),
              },
              updatedAt: new Date(),
            };
          }),
        }));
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
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== run.projectId) return p;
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
        set((state) => ({
          projects: state.projects.map((p) => {
            if (!p.researchRuns?.some((run) => run.id === runId)) return p;
            const runs = (p.researchRuns ?? []).map((r) =>
              r.id === runId ? { ...r, ...patch } : r,
            );
            const latest = runs[0];
            return {
              ...p,
              researchRuns: runs,
              researchReport: latest?.status === "done" || latest?.status === "partial"
                ? latest.report ?? p.researchReport
                : p.researchReport,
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
        get().setBriefForProject(currentProjectId, brief);
      },

      setBriefForProject: (projectId, brief) => {
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === projectId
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
        get().setBacklogForProject(currentProjectId, backlog);
      },

      setBacklogForProject: (projectId, backlog) => {
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === projectId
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
        get().setSolutionStateForProject(currentProjectId, state);
      },

      setSolutionStateForProject: (projectId, solutionState) => {
        set(s => ({
          projects: s.projects.map(p => 
            p.id === projectId
              ? { ...p, solutionState, updatedAt: new Date() }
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
        get().setProductSpecForProject(currentProjectId, spec);
      },

      setProductSpecForProject: (projectId, spec) => {
        set(s => ({
          projects: s.projects.map(p => 
            p.id === projectId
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
      openDocumentSection: (title) => set({ openDocumentSectionTitle: title }),
      setLoading: (loading, projectId) => {
        const targetProjectId = projectId ?? get().currentProjectId;
        if (!targetProjectId) return;
        set((state) => {
          const loadingProjectIds = loading
            ? Array.from(
                new Set([...state.loadingProjectIds, targetProjectId]),
              )
            : state.loadingProjectIds.filter(
                (pendingProjectId) =>
                  pendingProjectId !== targetProjectId,
              );
          return {
            loadingProjectIds,
            isLoading:
              state.currentProjectId !== null &&
              loadingProjectIds.includes(state.currentProjectId),
          };
        });
      },
      getChatErrorForProject: (projectId) => {
        const targetProjectId = projectId ?? get().currentProjectId;
        if (!targetProjectId) return null;
        return get().chatErrorsByProject[targetProjectId] ?? null;
      },
      clearChatError: (projectId) =>
        set((state) => {
          const targetProjectId = projectId ?? state.currentProjectId;
          if (!targetProjectId) return {};
          return {
            chatErrorsByProject: withoutProjectKey(
              state.chatErrorsByProject,
              targetProjectId,
            ),
          };
        }),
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
        welcomeAttemptedProjectIds: state.welcomeAttemptedProjectIds,
      }),
    }
  )
);

// Legacy alias for backward compatibility
export const initProject = (name: string) => {
  return useProjectStore.getState().createProject(name);
};
