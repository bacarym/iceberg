"use client";

import { useRef, useEffect, useState, Fragment } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { Icons } from "@/components/ui/icons";
import { ChatMessage, TypingIndicator } from "./chat-message";
import { ChatInput } from "./chat-input";
import { ResearchSourcePicker } from "./research-source-picker";
import { ResearchPlanEditor } from "./research-plan-editor";
import { ResearchRunning } from "./research-running";
import { ResearchSummary } from "./research-summary";
import { ResearchThemeBoard } from "./research-theme-board";
import {
  announceThemedPlan,
  formatPlanForRevision,
  themesFromAgents,
} from "@/lib/research/theme-agents";
import { formatDuration } from "@/lib/research/cost-estimator";
import { getResearchRunValidationError } from "@/lib/research/validation";
import { SolutionProgress } from "./solution-progress";
import { SolutionFinale } from "./solution-finale";
import { BriefPreview } from "./brief-preview";
import { ScopingWizard } from "./scoping-wizard";
import { loadRecentImagesForApi, type MessageAttachment } from "@/lib/chat-images";
import { withoutStrayIdeationWelcomes } from "@/lib/ideation-welcome";
import {
  earliestArtifactTimestamp,
  splitConversationAroundArtifacts,
} from "./split-conversation";
import type { DiscoveryState, Backlog, Brief, Message, Phase, ResearchProblem, ResearchReport, ResearchRun } from "@/types";
import { useProjectStore } from "@/store/project-store";
import {
  resolveAppModelId,
  resolveAppModelIdStrict,
} from "@/lib/llm/models";
import { PhaseNavigation } from "@/components/sidebar/phase-navigation";

interface ChatPanelProps {
  messages: Message[];
  onSendMessage: (content: string, attachments?: MessageAttachment[]) => void | Promise<void>;
  isLoading?: boolean;
  currentPhase: Phase;
  phases?: Record<Phase, import("@/types").PhaseStatus>;
  onPhaseChange?: (phase: Phase) => void;
  solutionWelcomeError?: string | null;
  solutionWelcomePending?: boolean;
  onRetrySolutionWelcome?: () => void;
  onDismissSolutionWelcome?: () => void;
  onOpenDocument?: () => void;
}

const phaseConfig: Record<Phase, { title: string; subtitle: string }> = {
  ideation: {
    title: "Discover",
    subtitle: "Frame the question, then choose where to look",
  },
  research: {
    title: "Validate",
    subtitle: "Finding evidence that this problem is real",
  },
  solution: {
    title: "Solution",
    subtitle: "Design your product step by step",
  },
};

function discoveryScopeKey(projectId: string, discovery?: DiscoveryState): string {
  return JSON.stringify([
    projectId, discovery?.stage, discovery?.brief,
    [...(discovery?.selectedSources ?? [])].sort(), discovery?.allowWebFallback,
  ]);
}

export function ChatPanel({
  messages,
  onSendMessage,
  isLoading = false,
  currentPhase,
  phases,
  onPhaseChange,
  solutionWelcomeError = null,
  solutionWelcomePending = false,
  onRetrySolutionWelcome,
  onDismissSolutionWelcome,
  onOpenDocument,
}: ChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const config = phaseConfig[currentPhase];
  const PhaseIcon = Icons[currentPhase];
  const [showResearch, setShowResearch] = useState(false);

  // Research v2 Plan Editor / Running state (replaces the legacy DeepResearch fork
  // once the Plan Editor UI lands — see spec §7).
  type PlanPhase = "idle" | "planning" | "editor" | "running" | "error";
  const [planPhase, setPlanPhase] = useState<PlanPhase>("idle");
  const [draftRun, setDraftRun] = useState<ResearchRun | null>(null);
  const [runningRunId, setRunningRunId] = useState<string | null>(null);
  const [initialRunningRun, setInitialRunningRun] = useState<ResearchRun | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const startRunInFlightRef = useRef(false);
  const [isStartingRun, setIsStartingRun] = useState(false);
  const [completedRun, setCompletedRun] = useState<ResearchRun | null>(null);
  const planRequestRef = useRef(0);
  const draftScopeRef = useRef<string | null>(null);
  
  const {
    getCurrentProject,
    setProjectModel,
    setDiscoveryForProject,
    topic,
    updateDocumentByTitle,
    updateDocumentByTitleForProject,
    getResearchReport,
    setResearchReport,
    createResearchRun,
    updateResearchRun,
    getLatestRun,
    getSolutionState,
    setBriefForProject,
    getBrief,
    clearBrief,
    setBacklogForProject,
    getBacklog,
    updateStory,
    splitStory,
    deleteStory,
    clearBacklog,
    chatErrorsByProject = {},
    clearChatError,
    prepareChatRetry,
    retryWelcomeMessage,
  } = useProjectStore();
  const project = getCurrentProject();
  const persistedRunningRun = project?.researchRuns?.find((run) => run.status === "running");
  const brief = getBrief();
  const backlog = getBacklog();
  const projectChatError = project
    ? chatErrorsByProject[project.id] ?? null
    : null;
  const displayedChatError =
    solutionWelcomeError ?? projectChatError?.message ?? null;

  const [isGenerating, setIsGenerating] = useState<"brief" | "backlog" | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [backlogError, setBacklogError] = useState<string | null>(null);
  const [retryDraft, setRetryDraft] = useState<{
    value: string;
    attachments?: MessageAttachment[];
    requestId: number;
  } | null>(null);

  const handleChatRetry = () => {
    if (solutionWelcomeError) {
      onRetrySolutionWelcome?.();
      return;
    }
    if (projectChatError?.kind === "welcome") {
      void retryWelcomeMessage();
      return;
    }
    const draft = prepareChatRetry();
    if (draft === null) return;
    setRetryDraft((current) => ({
      value: draft.content,
      attachments: draft.attachments,
      requestId: (current?.requestId ?? 0) + 1,
    }));
  };

  const handleDismissChatError = () => {
    if (solutionWelcomeError) {
      onDismissSolutionWelcome?.();
      return;
    }
    clearChatError();
  };

  const handleGenerateBrief = async () => {
    const proj = getCurrentProject();
    if (!proj || !proj.productSpec) return;
    const requestProjectId = proj.id;
    setIsGenerating("brief");
    setBriefError(null);
    try {
      const requestModelId = resolveAppModelIdStrict(proj.modelId);
      const images = await loadRecentImagesForApi(proj.messages);
      const res = await fetch("/api/solution/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: proj.id,
          projectName: proj.name,
          modelId: requestModelId,
          productSpec: proj.productSpec,
          selectedProblem: useProjectStore.getState().getSelectedProblem() || undefined,
          researchReport:
            proj.researchReport ??
            (proj.researchRuns && proj.researchRuns[0]?.report) ??
            undefined,
          images,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Brief generation failed");
      }
      const data = (await res.json()) as { brief: Brief };
      setBriefForProject(requestProjectId, data.brief);
      updateDocumentByTitleForProject(requestProjectId, "Build Brief", [
        { id: Math.random().toString(36).slice(2), type: "text", value: data.brief.markdown },
      ]);
    } catch (err) {
      setBriefError((err as Error).message);
    } finally {
      setIsGenerating(null);
    }
  };

  const handleRegenerateBrief = async () => {
    clearBrief();
    await handleGenerateBrief();
  };

  const handleGenerateBacklog = async () => {
    const proj = getCurrentProject();
    if (!proj || !proj.productSpec) return;
    const requestProjectId = proj.id;
    setIsGenerating("backlog");
    setBacklogError(null);
    try {
      const requestModelId = resolveAppModelIdStrict(proj.modelId);
      const images = await loadRecentImagesForApi(proj.messages);
      const res = await fetch("/api/solution/scoping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: proj.id,
          projectName: proj.name,
          modelId: requestModelId,
          productSpec: proj.productSpec,
          mvpFeatures: proj.brief?.mvpFeatures,
          selectedProblem: useProjectStore.getState().getSelectedProblem() || undefined,
          images,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Scoping generation failed");
      }
      const data = (await res.json()) as { backlog: Backlog };
      setBacklogForProject(requestProjectId, data.backlog);
    } catch (err) {
      setBacklogError((err as Error).message);
    } finally {
      setIsGenerating(null);
    }
  };

  const handleRegenerateBacklog = async () => {
    clearBacklog();
    await handleGenerateBacklog();
  };

  const solutionComplete = !!project?.solutionState?.isComplete;
  const showSolutionFinale = project?.currentPhase === "solution" && solutionComplete;
  const visibleMessages = withoutStrayIdeationWelcomes(messages, currentPhase);
  const { before: messagesBeforeArtifacts, after: messagesAfterArtifacts } =
    splitConversationAroundArtifacts(
      visibleMessages,
      earliestArtifactTimestamp(brief, backlog),
    );
  
  // Get persisted research report from store
  const savedReport = getResearchReport();
  const researchCompleted = !!savedReport;
  
  // Get solution state for progress indicator
  const solutionState = getSolutionState();
  const currentLevel = solutionState?.currentLevel || 1;
  const completedLevels = solutionState?.levels
    ?.filter(l => l.isComplete)
    ?.map(l => l.level) || [];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  useEffect(() => () => { planRequestRef.current += 1; }, []);

  // Show research component when entering research phase
  useEffect(() => {
    if (currentPhase === "research") {
      setShowResearch(true);
    }
  }, [currentPhase]);

  useEffect(() => {
    if (!persistedRunningRun || runningRunId) return;
    planRequestRef.current += 1;
    draftScopeRef.current = null;
    setDraftRun(null);
    setRunningRunId(persistedRunningRun.id);
    setInitialRunningRun(persistedRunningRun);
    setPlanPhase("running");
  }, [persistedRunningRun, runningRunId]);

  const getQualificationData = (currentProject = project) => {
    const framingMessages = (currentProject?.messages ?? messages).filter((message) => message.phase !== "solution");
    const fullConversation = framingMessages
      .map((message) => `${message.role}: ${message.content}`).join("\n\n");
    const firstRequest = framingMessages.find((message) => message.role === "user")?.content;
    const researchTopic = currentProject?.discovery?.brief || firstRequest || topic || currentProject?.name || "";
    return {
      researchTopic,
      fullContext: `CURRENT RESEARCH BRIEF: ${researchTopic}\n\nConversation (latest corrections take precedence):\n${fullConversation}`,
    };
  };
  const sourceChoice: DiscoveryState = project?.discovery ?? {
    stage: "choosing_sources", brief: getQualificationData().researchTopic,
    recommendedSources: [], selectedSources: [], allowWebFallback: false,
  };
  const french = /[àâçéèêëîïôùûüœ]|\b(je|moi|veux|chercher|recherche|trouve|marché|idées)\b/i.test(
    messages.filter((message) => message.role === "user").map((message) => message.content).join(" "),
  );

  // ─── Research v2 Plan Editor flow ────────────────────────────────────
  const generatePlan = async (
    mode: "quick" | "deep" = "deep",
    revision?: { instruction: string; previous: ResearchRun },
    selection?: DiscoveryState,
  ) => {
    const p = getCurrentProject();
    if (!p) return;
    const choice = selection ?? p.discovery;
    const requestId = ++planRequestRef.current;
    const scopeKey = discoveryScopeKey(p.id, choice);
    const requestIsCurrent = () => {
      const latest = getCurrentProject();
      return requestId === planRequestRef.current && !!latest &&
        discoveryScopeKey(latest.id, latest.discovery) === scopeKey;
    };
    setPlanError(null);
    try {
      if (!choice || choice.stage !== "ready" || !choice.selectedSources.length) {
        throw new Error(french ? "Choisis les sources avant de préparer le plan." : "Choose sources before preparing the plan.");
      }
      let requestModelId;
      try {
        requestModelId = resolveAppModelIdStrict(p.modelId);
      } catch {
        throw new Error(
          "This project has an unsupported model. Select a valid model before planning research.",
        );
      }
      const { researchTopic: rt, fullContext: fc } = getQualificationData(p);
      setPlanPhase("planning");
      const images = await loadRecentImagesForApi(p.messages);
      if (!requestIsCurrent()) return;
      const context = revision
        ? `${fc}\n\nPREVIOUS UNEXECUTED PLAN (not evidence or user-selected sectors):\n${formatPlanForRevision(revision.previous)}\n\nRevise the collection methods according to the user request. Discard any unsupported sectors or ideas from this draft.\nUSER REQUEST: ${revision.instruction}`
        : fc;
      const res = await fetch("/api/research/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: p.id,
          topic: choice.brief || rt || p.name,
          context,
          allowedSources: choice.selectedSources,
          allowWebFallback: choice.allowWebFallback,
          mode,
          modelId: requestModelId,
          images,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Plan generation failed");
      }
      const data = (await res.json()) as { run: ResearchRun };
      if (!requestIsCurrent()) return;
      draftScopeRef.current = scopeKey;
      setDraftRun(data.run);
      setPlanPhase("editor");
      useProjectStore.getState().addMessage(
        "assistant",
        announceThemedPlan(themesFromAgents(data.run.agents), french),
        { type: "research-plan" },
      );
    } catch (err) {
      if (!requestIsCurrent()) return;
      setPlanError((err as Error).message);
      setPlanPhase("error");
    }
  };

  const sendChatMessage = async (content: string, attachments?: MessageAttachment[]) => {
    const previousDraft = planPhase === "editor" ? draftRun : null;
    const requestProject = getCurrentProject();
    const previousDiscovery = requestProject?.discovery;
    // A correction invalidates the old plan immediately, including a pending response.
    if (!researchCompleted && planPhase !== "running") {
      planRequestRef.current += 1;
      draftScopeRef.current = null;
      setDraftRun(null);
      setPlanPhase("idle");
    }
    const revisionId = planRequestRef.current;
    await onSendMessage(content, attachments);
    const latest = getCurrentProject();
    if (
      previousDraft && latest?.id === requestProject?.id &&
      revisionId === planRequestRef.current &&
      latest?.discovery !== previousDiscovery &&
      latest?.discovery?.stage === "ready" &&
      !useProjectStore.getState().chatErrorsByProject?.[latest.id]
    ) {
      await generatePlan(previousDraft.mode, { instruction: content, previous: previousDraft }, latest.discovery);
    }
  };

  const startRun = async (run: ResearchRun) => {
    if (startRunInFlightRef.current) return;
    startRunInFlightRef.current = true;
    setIsStartingRun(true);
    setPlanError(null);
    try {
      const currentProject = getCurrentProject();
      if (
        isLoading || !currentProject || currentProject.discovery?.stage !== "ready" ||
        draftScopeRef.current !== discoveryScopeKey(currentProject.id, currentProject.discovery)
      ) {
        throw new Error(french
          ? "La demande a changé. Prépare un nouveau plan avant de lancer la recherche."
          : "The request changed. Prepare a new plan before launching research.");
      }
      const requestRun: ResearchRun = {
        ...run,
        modelId: resolveAppModelIdStrict(
          (run as { modelId?: unknown }).modelId,
        ),
      };
      const res = await fetch("/api/research/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start",
          runId: run.id,
          payload: { run: requestRun },
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Run start failed");
      }
      setRunningRunId(run.id);
      setInitialRunningRun({ ...requestRun, status: "running" });
      setPlanPhase("running");
      createResearchRun({ ...requestRun, status: "running" });
    } catch (err) {
      setPlanError((err as Error).message);
      setPlanPhase("error");
    } finally {
      startRunInFlightRef.current = false;
      setIsStartingRun(false);
    }
  };

  const cancelRun = async () => {
    if (!runningRunId) return;
    const projectId = getCurrentProject()?.id;
    setPlanError(null);
    try {
      const response = await fetch("/api/research/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", runId: runningRunId }),
      });
      if (response.ok && (await response.json()).accepted === true) {
        updateResearchRun(runningRunId, { status: "cancelled", cancelledAt: new Date().toISOString() });
        setRunningRunId(null);
        setInitialRunningRun(null);
        setPlanPhase("idle");
        return;
      }
      if (response.status === 409) {
        const snapshotResponse = await fetch(`/api/research/run/${runningRunId}`);
        const snapshot = await snapshotResponse.json();
        if (
          snapshotResponse.ok && !getResearchRunValidationError(snapshot) &&
          snapshot.id === runningRunId && snapshot.projectId === projectId &&
          ["done", "partial", "failed", "cancelled"].includes(snapshot.status)
        ) {
          handleRunTerminal(snapshot);
          return;
        }
      }
    } catch {
      // Keep tracking this run until the server confirms a terminal state.
    }
    setPlanError(french
      ? "L’annulation n’a pas pu être confirmée. Réessaie avant de préparer une autre recherche."
      : "Cancellation could not be confirmed. Retry before preparing another research plan.");
  };

  const handlePollingError = () => {
    void cancelRun();
  };

  const handleRunTerminal = (run: ResearchRun) => {
    updateResearchRun(run.id, run);
    if (getCurrentProject()?.id !== run.projectId) return;
    setRunningRunId(null);
    setInitialRunningRun(null);
    if (run.status === "failed") {
      setPlanError(run.error || "Research run failed.");
      setPlanPhase("error");
      return;
    }
    if (run.status === "cancelled") {
      setPlanPhase("idle");
      return;
    }
    setCompletedRun(run);
    if (run.report) {
      setResearchReport(run.report);
      updateDocumentByTitle("Research Report", [
        {
          id: Math.random().toString(36).slice(2),
          type: "text",
          value: run.report.report,
        },
      ]);

      // Inject an actionable recap message into the chat so the user gets a
      // clear "what now?" the moment research finishes — without depending
      // on the LLM to summarize. Skip if a recap is already there (idempotent).
      const { addMessage } = useProjectStore.getState();
      const proj = getCurrentProject();
      const alreadyHasRecap = proj?.messages.some(
        (m) => m.metadata?.type === "research-recap",
      );
      if (!alreadyHasRecap) {
        const recap = buildResearchRecap(run.report, messages);
        addMessage("assistant", recap, { type: "research-recap" });
      }

      // Scroll the verdict card into view shortly after the recap is rendered,
      // overriding the default auto-scroll-to-bottom so the user actually sees
      // the Go/No-Go verdict instead of landing at the bottom of the report.
      setTimeout(() => {
        const verdictEl = document.getElementById("research-verdict");
        if (verdictEl) {
          verdictEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 600);
    }
    setPlanPhase("idle");
  };

  // Handle clicking on a problem to start ideation
  const handleProblemClick = (problem: ResearchProblem) => {
    const { setPhase, setSelectedProblem } = useProjectStore.getState();
    // Store the selected problem
    setSelectedProblem(problem);
    // Move to solution phase - the welcome message will be sent there
    setPhase("solution");
  };

  // Handle viewing full report in document panel
  const handleViewFullReport = () => {
    const { toggleDocumentPanel, isDocumentPanelCollapsed, openDocumentSection } =
      useProjectStore.getState();
    if (isDocumentPanelCollapsed) {
      toggleDocumentPanel();
    }
    openDocumentSection("Research Report");
    onOpenDocument?.();
  };

  return (
    <div className="workspace-chat">
      {/* Header */}
      <div className="workspace-toolbar">
        <div className="flex min-w-0 items-center gap-1">
          <Link
            href="/dashboard"
            aria-label="Back to dashboard"
            className="workspace-icon-button shrink-0"
          >
            <Icons.arrowRight className="h-4 w-4 rotate-180" />
          </Link>
          {phases && onPhaseChange ? (
            <PhaseNavigation
              currentPhase={currentPhase}
              phases={phases}
              onPhaseChange={onPhaseChange}
              variant="compact"
            />
          ) : (
            <div className="flex min-w-0 items-center gap-2 px-1">
              <PhaseIcon className="h-3.5 w-3.5 shrink-0 text-fg" />
              <span className="workspace-toolbar-title">{config.title}</span>
            </div>
          )}
        </div>

        {currentPhase === "solution" && (
          <div className="min-w-0 max-w-[48%] overflow-hidden">
            <SolutionProgress
              currentLevel={currentLevel}
              completedLevels={completedLevels}
            />
          </div>
        )}
      </div>

      {/* Messages + active phase block */}
      <div ref={scrollRef} className="workspace-thread">
        {/* Welcome card — shown before the first message arrives */}
        {messages.length === 0 && !showResearch && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="workspace-thread-block"
          >
            <div className="min-w-0">
              <div className="workspace-inset-row p-4 text-center">
                <div className="mx-auto mb-3 flex h-8 w-8 items-center justify-center text-fg">
                  <Icons.ideation className="h-4 w-4" />
                </div>
                <h3 className="workspace-artifact-title mb-2">
                  {"Let\u2019s discover a problem worth solving"}
                </h3>
                <p className="workspace-card-copy mx-auto max-w-sm text-fg-muted">
                  Describe a problem you&apos;ve noticed or an idea you&apos;re curious about. I&apos;ll help you figure out if it&apos;s real.
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {/* Messages before a generated brief/backlog stay above those artifacts.
            Replies sent afterwards render below so they are not buried. */}
        <ConversationMessages
          messages={messagesBeforeArtifacts}
          researchCompleted={researchCompleted}
        />

        {/* Research v2 Plan Editor flow — rendered AFTER messages so it's
            visible at the bottom right after the phase transition (the chat
            auto-scrolls to scrollHeight on every message change). */}
        {currentPhase === "research" && showResearch && !researchCompleted && (
          <div className="workspace-thread-block">
            <div className="min-w-0 space-y-4">
              {planPhase === "idle" && sourceChoice.stage !== "clarifying" && (
                <ResearchSourcePicker
                  key={`${project?.id}:${JSON.stringify(sourceChoice)}`}
                  discovery={sourceChoice}
                  french={french}
                  disabled={isLoading}
                  onConfirm={(sources, allowWebFallback) => {
                    if (!project || sourceChoice.stage === "clarifying") return;
                    const confirmed: DiscoveryState = { ...sourceChoice, stage: "ready", selectedSources: sources, allowWebFallback };
                    setDiscoveryForProject(project.id, confirmed);
                    void generatePlan("deep", undefined, confirmed);
                  }}
                />
              )}

              {planPhase === "planning" && (
                <div className="workspace-inset-row flex items-center gap-3 p-4">
                  <Icons.loading className="w-5 h-5 animate-spin text-primary" />
                  <span className="text-fg-secondary">
                    Generating a research plan from the catalog…
                  </span>
                </div>
              )}

              {planPhase === "editor" && draftRun && (
                <div className="space-y-3">
                <button type="button" disabled={isStartingRun} className="workspace-btn-ghost" onClick={() => { setDraftRun(null); setPlanPhase("idle"); }}>
                  {french ? "Modifier les sources" : "Change sources"}
                </button>
                <ResearchPlanEditor
                  run={draftRun}
                  french={french}
                  onRunChange={setDraftRun}
                  onStart={startRun}
                  onCancel={() => {
                    setDraftRun(null);
                    setPlanPhase("idle");
                  }}
                  onRegeneratePlan={async (mode) => {
                    await generatePlan(mode);
                  }}
                  isStarting={isStartingRun || isLoading}
                />
                </div>
              )}

              {planPhase === "running" && runningRunId && (
                <div className="space-y-3">
                {planError && <p role="alert" className="text-sm text-error">{planError}</p>}
                <ResearchRunning
                  runId={runningRunId}
                  initialRun={initialRunningRun ?? undefined}
                  onComplete={handleRunTerminal}
                  onFailed={handleRunTerminal}
                  onCancel={cancelRun}
                  onPollingError={handlePollingError}
                />
                </div>
              )}

              {planPhase === "error" && (
                <div className="workspace-inset-row flex items-center justify-between border-error/30 bg-error-muted p-4">
                  <div className="text-sm text-error">
                    {planError || "Something went wrong"}
                  </div>
                  <button
                    onClick={() => setPlanPhase("idle")}
                    className="workspace-btn"
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Research Summary - shows after research is complete */}
        {currentPhase === "research" && researchCompleted && savedReport && (
          <div className="workspace-thread-block">
            <div className="min-w-0 space-y-4">
              {(completedRun ?? getLatestRun()) && (
                <ResearchThemeBoard
                  phase="completed"
                  themes={themesFromAgents((completedRun ?? getLatestRun())!.agents)}
                  stats={{
                    results: savedReport.stats.totalSources,
                    sources: `${savedReport.stats.agentCount} sources`,
                    duration: formatDuration(
                      Math.max(1, Math.round(savedReport.stats.totalTimeMs / 1000)),
                    ),
                  }}
                />
              )}
              <ResearchSummary
                title={savedReport.title || "Research Complete"}
                insights={savedReport.insights || []}
                topProblems={savedReport.topProblems || []}
                stats={{
                  totalSources: savedReport.stats.totalSources,
                  agentCount: savedReport.stats.agentCount || savedReport.agents.length,
                  totalTimeMs: savedReport.stats.totalTimeMs,
                }}
                tiktokAssessment={savedReport.tiktokAssessment}
                isTikTokOnly={
                  savedReport.agents.length > 0 &&
                  savedReport.agents.every(
                    (agent) => agent.sourceId === "apify-tiktok",
                  )
                }
                onProblemClick={handleProblemClick}
                onViewFullReport={handleViewFullReport}
              />
            </div>
          </div>
        )}

        {/* Solution Finalization — Brief + Scoping fork at end of Level 5 */}
        {showSolutionFinale && project && (
          <div className="workspace-thread-block">
            <div className="min-w-0 space-y-4">
              <SolutionFinale
                hasBrief={!!brief}
                hasBacklog={!!backlog}
                isGenerating={isGenerating}
                onGenerateBrief={handleGenerateBrief}
                onGenerateBacklog={handleGenerateBacklog}
                briefGeneratedAt={brief?.generatedAt}
                backlogGeneratedAt={backlog?.generatedAt}
              />
              {briefError && (
                <div className="workspace-inset-row flex items-center justify-between gap-2 border-error/30 bg-error-muted p-3 text-[13px] text-error">
                  <span>{briefError}</span>
                  <button onClick={handleGenerateBrief} className="underline font-medium">
                    Retry
                  </button>
                </div>
              )}
              {backlogError && (
                <div className="workspace-inset-row flex items-center justify-between gap-2 border-error/30 bg-error-muted p-3 text-[13px] text-error">
                  <span>{backlogError}</span>
                  <button onClick={handleGenerateBacklog} className="underline font-medium">
                    Retry
                  </button>
                </div>
              )}
              {isGenerating === "brief" && !brief && (
                <div className="workspace-inset-row animate-pulse p-4">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="w-5 h-5 rounded-full bg-bg-secondary" />
                    <div className="h-4 w-48 rounded bg-bg-secondary" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 w-3/4 rounded bg-bg-secondary" />
                    <div className="h-3 w-full rounded bg-bg-secondary" />
                    <div className="h-3 w-5/6 rounded bg-bg-secondary" />
                  </div>
                  <p className="text-xs text-fg-muted mt-4">
                    Generating your build brief… this takes about 15 seconds.
                  </p>
                </div>
              )}
              {isGenerating === "backlog" && !backlog && (
                <div className="workspace-inset-row animate-pulse p-4">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="w-5 h-5 rounded-full bg-bg-secondary" />
                    <div className="h-4 w-48 rounded bg-bg-secondary" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-3 w-3/4 rounded bg-bg-secondary" />
                    <div className="h-3 w-full rounded bg-bg-secondary" />
                  </div>
                  <p className="text-xs text-fg-muted mt-4">
                    Drafting user stories from your MVP features…
                  </p>
                </div>
              )}
              {brief && (
                <BriefPreview
                  brief={brief}
                  projectName={project.name}
                  onRegenerate={handleRegenerateBrief}
                  isRegenerating={isGenerating === "brief"}
                />
              )}
              {backlog && project.productSpec && (
                <ScopingWizard
                  backlog={backlog}
                  projectName={project.name}
                  projectId={project.id}
                  modelId={project.modelId}
                  onUpdateStory={updateStory}
                  onSplitStory={splitStory}
                  onDeleteStory={deleteStory}
                  onRegenerateBacklog={handleRegenerateBacklog}
                  productSpecForRefine={project.productSpec}
                  isRegenerating={isGenerating === "backlog"}
                />
              )}
            </div>
          </div>
        )}

        <ConversationMessages
          messages={messagesAfterArtifacts}
          researchCompleted={researchCompleted}
        />
        {isLoading && <TypingIndicator />}
      </div>

      {displayedChatError && (
        <div className="border-t border-line/50 bg-transparent px-4 pt-3">
          <div
            role="alert"
            aria-live="polite"
            className="workspace-inset-row flex items-center gap-2 border-error/30 bg-error-muted px-3 py-2 text-error"
          >
            <Icons.error className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-xs leading-5">
              {displayedChatError}
            </span>
            <button
              type="button"
              onClick={handleChatRetry}
              className="workspace-btn-ghost shrink-0 text-[var(--workspace-danger)]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleDismissChatError}
              aria-label="Dismiss error"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-error/70 hover:bg-error/10 hover:text-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error/30"
            >
              <Icons.close className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Input */}
      <ChatInput
        key={retryDraft?.requestId ?? 0}
        onSend={(content, attachments) => {
          void sendChatMessage(content, attachments);
        }}
        modelId={resolveAppModelId(project?.modelId)}
        onModelChange={setProjectModel}
        isLoading={isLoading || isStartingRun}
        modelSelectionDisabled={solutionWelcomePending}
        initialValue={retryDraft?.value}
        initialAttachments={retryDraft?.attachments}
        autoFocus={!!retryDraft}
        hideTopBorder={!!displayedChatError}
        placeholder={
          planPhase === "editor"
            ? "Change the plan…"
            : "Reply..."
        }
      />
    </div>
  );
}

function ConversationMessages({
  messages,
  researchCompleted,
}: {
  messages: Message[];
  researchCompleted: boolean;
}) {
  if (messages.length === 0) return null;

  return (
    <AnimatePresence mode="popLayout">
      {messages
        .filter((m) => !(researchCompleted && m.metadata?.type === "bridge"))
        .map((message, index, arr) => (
          <Fragment key={message.id}>
            {index > 0 && message.phase !== arr[index - 1].phase && (
              <PhaseTransitionCard
                fromPhase={arr[index - 1].phase}
                toPhase={message.phase}
              />
            )}
            <ChatMessage
              message={message}
              isLatest={index === arr.length - 1}
            />
          </Fragment>
        ))}
    </AnimatePresence>
  );
}

/* ── Phase Transition Card ──────────────────────────────────────────── */

const transitionSummary: Record<string, string> = {
  "ideation→research": "Problem qualified — let\u2019s validate with real data.",
  "research→solution": "Research complete — time to design your product.",
};

function PhaseTransitionCard({
  fromPhase,
  toPhase,
}: {
  fromPhase: Phase;
  toPhase: Phase;
}) {
  const ToIcon = Icons[toPhase];
  const summary =
    transitionSummary[`${fromPhase}\u2192${toPhase}`] ??
    "Moving to the next phase.";

  return (
    <div className="workspace-thread-block py-5">
      <div className="min-w-0">
        <div className="flex items-center gap-3 mb-3">
          <div className="flex-1 h-px bg-line" />
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-bg-secondary border border-line">
            <Icons.check className="w-3.5 h-3.5 text-success" />
            <span className="text-xs text-fg-muted">
              {phaseConfig[fromPhase].title} complete
            </span>
          </div>
          <div className="flex-1 h-px bg-line" />
        </div>

        <div className="workspace-list-card py-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-primary-muted">
              <ToIcon className="w-4 h-4 text-primary" />
            </div>
          <div className="min-w-0">
            <p className="workspace-list-card-title">
              {phaseConfig[toPhase].title}
            </p>
            <p className="workspace-list-card-meta mt-0.5">{summary}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Research Recap Builder ──────────────────────────────────────────
 *
 * Templated, deterministic recap message inserted into the chat the moment
 * a research run completes. Gives the user an immediate, scannable "what
 * now?" without depending on a follow-up LLM call.
 *
 * Language is picked heuristically from the most recent user message: if
 * it contains common French function words, render French; otherwise
 * English. This matches the same prompt-level "match user's language"
 * directive applied to the rest of the coach.
 */

function detectFrench(messages: Message[]): boolean {
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (!lastUser) return false;
  const t = lastUser.content.toLowerCase();
  // Cheap French-word heuristic. Avoids pulling in a language detection lib.
  const fr = /\b(le|la|les|je|tu|nous|vous|c'est|ça|ce|cette|et|mais|pour|avec|sans|déjà|chez|recherche|problème|dois|veux|peut|être|fais|faut|oui|non)\b/;
  return fr.test(t);
}

function buildResearchRecap(report: ResearchReport, messages: Message[]): string {
  const isFR = detectFrench(messages);
  const top = report.topProblems?.[0];
  const top3 = (report.topProblems ?? []).slice(0, 3);
  const sources = report.stats?.totalSources ?? 0;
  const agents = report.stats?.agentCount ?? report.agents?.length ?? 0;
  const seconds = Math.round((report.stats?.totalTimeMs ?? 0) / 1000);
  const isTikTokOnly =
    report.agents.length > 0 &&
    report.agents.every((agent) => agent.sourceId === "apify-tiktok");

  if (isTikTokOnly && report.tiktokAssessment) {
    const assessment = report.tiktokAssessment;
    return isFR
      ? `**Recherche TikTok terminée — preuve d'attention uniquement**

Niveau de preuve : **${assessment.evidenceLevel}** · ${sources} éléments · ${seconds}s

Ce signal ne valide ni la conversion, ni la rétention, ni la rentabilité.

**Prochain test :** ${assessment.toTest}`
      : `**TikTok research complete — attention evidence only**

Evidence level: **${assessment.evidenceLevel}** · ${sources} items · ${seconds}s

This signal does not validate conversion, retention, or profitability.

**Next test:** ${assessment.toTest}`;
  }

  let signal: string;
  if (!top) {
    signal = isFR ? "Aucun problème extrait" : "No problem extracted";
  } else if (top.intensity >= 7) {
    signal = isFR ? `Signal fort (${top.intensity}/10)` : `Strong signal (${top.intensity}/10)`;
  } else if (top.intensity >= 5) {
    signal = isFR ? `Signal modéré (${top.intensity}/10)` : `Moderate signal (${top.intensity}/10)`;
  } else {
    signal = isFR ? `Signal faible (${top.intensity}/10)` : `Weak signal (${top.intensity}/10)`;
  }

  const header = isFR
    ? "**Recherche terminée** — voici la synthèse :"
    : "**Research complete** — here's the synthesis:";
  const stats = isFR
    ? `${signal} · ${sources} sources · ${agents} agents · ${seconds}s`
    : `${signal} · ${sources} sources · ${agents} agents · ${seconds}s`;
  const topTitle = isFR ? "**Top 3 problèmes :**" : "**Top 3 problems:**";
  const top3Lines = top3
    .map(
      (p, i) =>
        `${i + 1}. **${p.problem}** — ${p.intensity}/10 (${p.mentions ?? 0} mentions)`,
    )
    .join("\n");
  const cta = isFR
    ? `**À toi de jouer :**
- Clique sur un problème dans la card ci-dessous pour voir les preuves et solutions actionnables
- Clique **Pursue → Solution phase** sur le verdict pour partir sur le top problème
- Clique **Kill this idea** si le signal est trop faible
- Ou pose-moi une question sur le rapport pour creuser`
    : `**Your move:**
- Click a problem in the card below for evidence and actionable solutions
- Click **Pursue → Solution phase** on the verdict to go with the top problem
- Click **Kill this idea** if the signal is too weak
- Or ask me a question about the report to dig deeper`;

  return `${header}

${stats}

${topTitle}
${top3Lines || (isFR ? "_(aucun problème)_" : "_(no problem)_")}

${cta}`;
}
