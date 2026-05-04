"use client";

import { useRef, useEffect, useState, Fragment } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { ChatMessage, TypingIndicator } from "./chat-message";
import { ChatInput } from "./chat-input";
import { ResearchPlanEditor } from "./research-plan-editor";
import { ResearchRunning } from "./research-running";
import { ResearchSummary } from "./research-summary";
import { SolutionProgress } from "./solution-progress";
import { SolutionFinale } from "./solution-finale";
import { BriefPreview } from "./brief-preview";
import { ScopingWizard } from "./scoping-wizard";
import type { Backlog, Brief, Message, Phase, ResearchProblem, ResearchReport, ResearchRun } from "@/types";
import { useProjectStore } from "@/store/project-store";

interface ChatPanelProps {
  messages: Message[];
  onSendMessage: (content: string) => void;
  isLoading?: boolean;
  currentPhase: Phase;
}

const phaseConfig: Record<Phase, { title: string; subtitle: string }> = {
  ideation: {
    title: "Discover",
    subtitle: "Let's qualify your idea step by step",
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

export function ChatPanel({
  messages,
  onSendMessage,
  isLoading = false,
  currentPhase,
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
  
  const {
    getCurrentProject,
    topic,
    updateDocumentByTitle,
    getResearchReport,
    setResearchReport,
    getSolutionState,
    setBrief,
    getBrief,
    clearBrief,
    setBacklog,
    getBacklog,
    updateStory,
    splitStory,
    deleteStory,
    clearBacklog,
  } = useProjectStore();
  const project = getCurrentProject();
  const brief = getBrief();
  const backlog = getBacklog();

  const [isGenerating, setIsGenerating] = useState<"brief" | "backlog" | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);
  const [backlogError, setBacklogError] = useState<string | null>(null);

  const handleGenerateBrief = async () => {
    const proj = getCurrentProject();
    if (!proj || !proj.productSpec) return;
    setIsGenerating("brief");
    setBriefError(null);
    try {
      const res = await fetch("/api/solution/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: proj.id,
          projectName: proj.name,
          productSpec: proj.productSpec,
          selectedProblem: useProjectStore.getState().getSelectedProblem() || undefined,
          researchReport:
            proj.researchReport ??
            (proj.researchRuns && proj.researchRuns[0]?.report) ??
            undefined,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Brief generation failed");
      }
      const data = (await res.json()) as { brief: Brief };
      setBrief(data.brief);
      updateDocumentByTitle("Build Brief", [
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
    setIsGenerating("backlog");
    setBacklogError(null);
    try {
      const res = await fetch("/api/solution/scoping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: proj.id,
          projectName: proj.name,
          productSpec: proj.productSpec,
          mvpFeatures: proj.brief?.mvpFeatures,
          selectedProblem: useProjectStore.getState().getSelectedProblem() || undefined,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Scoping generation failed");
      }
      const data = (await res.json()) as { backlog: Backlog };
      setBacklog(data.backlog);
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

  // Show research component when entering research phase
  useEffect(() => {
    if (currentPhase === "research") {
      setShowResearch(true);
    }
  }, [currentPhase]);

  // Extract qualification data from ideation messages for research
  const getQualificationData = () => {
    // Get ALL ideation messages (both user and assistant)
    const ideationMessages = messages.filter(m => m.phase === "ideation");
    
    // Build full conversation context for research
    const fullConversation = ideationMessages
      .map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
      .join("\n\n");
    
    // Extract what the USER specifically said (their requests/topics)
    const userMessages = ideationMessages
      .filter(m => m.role === "user")
      .map(m => m.content);
    
    // The first user message is typically the main topic
    const firstUserMessage = userMessages[0] || "";
    const allUserMessages = userMessages.join(" | ");
    
    // Extract assistant content for structured data
    const assistantContent = ideationMessages
      .filter(m => m.role === "assistant")
      .map(m => m.content)
      .join("\n");

    // Extract target audience from assistant messages
    const targetMatch = assistantContent.match(/🎯\s*\*?\*?(?:Cible|Target)\*?\*?\s*:?\s*(.+?)(?:\n|❗)/s);
    const targetAudience = targetMatch ? targetMatch[1].trim() : allUserMessages || topic || "";

    // Extract problem from assistant messages
    const problemMatch = assistantContent.match(/❗\s*\*?\*?(?:Problème|Problem|Focus)\*?\*?\s*:?\s*(.+?)(?:\n|💡)/s);
    const problem = problemMatch ? problemMatch[1].trim() : "";

    // The research topic should be the user's EXACT words from their first message
    // This ensures we research exactly what they asked about (e.g., "Ledger ecommerce")
    const researchTopic = firstUserMessage || topic || project?.name || "";

    // Return both structured data AND full context
    return { 
      targetAudience, 
      problem,
      researchTopic,
      // Full context including what user said
      fullContext: `RESEARCH TOPIC: ${researchTopic}\n\nUser's messages: ${allUserMessages}\n\nFull conversation:\n${fullConversation}`
    };
  };

  // ─── Research v2 Plan Editor flow ────────────────────────────────────
  const generatePlan = async (mode: "quick" | "deep" = "deep") => {
    const p = getCurrentProject();
    if (!p) return;
    const { researchTopic: rt, fullContext: fc } = getQualificationData();
    setPlanError(null);
    setPlanPhase("planning");
    try {
      const res = await fetch("/api/research/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: p.id,
          topic: rt || p.name,
          context: fc,
          mode,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Plan generation failed");
      }
      const data = (await res.json()) as { run: ResearchRun };
      setDraftRun(data.run);
      setPlanPhase("editor");
    } catch (err) {
      setPlanError((err as Error).message);
      setPlanPhase("error");
    }
  };

  const startRun = async (run: ResearchRun) => {
    setPlanError(null);
    try {
      const res = await fetch("/api/research/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start",
          runId: run.id,
          payload: { run },
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Run start failed");
      }
      setRunningRunId(run.id);
      setInitialRunningRun({ ...run, status: "running" });
      setPlanPhase("running");
    } catch (err) {
      setPlanError((err as Error).message);
      setPlanPhase("error");
    }
  };

  const cancelRun = async () => {
    if (!runningRunId) return;
    try {
      await fetch("/api/research/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", runId: runningRunId }),
      });
    } catch {
      // swallow — polling will detect terminal state
    }
  };

  const handleRunTerminal = (run: ResearchRun) => {
    setRunningRunId(null);
    setInitialRunningRun(null);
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
    const { toggleDocumentPanel, isDocumentPanelCollapsed } = useProjectStore.getState();
    // Open document panel if collapsed
    if (isDocumentPanelCollapsed) {
      toggleDocumentPanel();
    }
    // Scroll to Research Report section after a short delay
    setTimeout(() => {
      const section = document.querySelector('[data-section="Research Report"]');
      if (section) {
        section.scrollIntoView({ behavior: 'smooth' });
      }
    }, 300);
  };

  return (
    <div className="flex flex-col h-full bg-bg">
      {/* Header */}
      <div className="px-6 py-3 border-b border-line/50 bg-bg">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center shrink-0">
            <PhaseIcon className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <span className="text-lg font-semibold text-fg">{config.title}</span>
            <p className="text-sm text-fg-secondary">{config.subtitle}</p>
          </div>
        </div>

        {currentPhase === "solution" && (
          <div className="mt-3">
            <SolutionProgress 
              currentLevel={currentLevel} 
              completedLevels={completedLevels} 
            />
          </div>
        )}
      </div>

      {/* Messages + active phase block */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {/* Welcome card — shown before the first message arrives */}
        {messages.length === 0 && !showResearch && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-6"
          >
            <div className="max-w-xl mx-auto">
              <div className="bg-surface rounded-2xl border border-line p-8 text-center">
                <div className="w-12 h-12 rounded-2xl bg-primary-muted flex items-center justify-center mx-auto mb-4">
                  <Icons.ideation className="w-6 h-6 text-primary" />
                </div>
                <h3 className="text-base font-semibold text-fg mb-2">
                  {"Let\u2019s discover a problem worth solving"}
                </h3>
                <p className="text-sm text-fg-muted leading-relaxed max-w-sm mx-auto">
                  Describe a problem you&apos;ve noticed or an idea you&apos;re curious about. I&apos;ll help you figure out if it&apos;s real.
                </p>
              </div>
            </div>
          </motion.div>
        )}

        {/* Messages — render all phases; insert transition cards at boundaries.
            Once research completes, the "bridge" hint message becomes obsolete
            (the recap takes over) so we hide it. */}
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

        {isLoading && <TypingIndicator />}

        {/* Research v2 Plan Editor flow — rendered AFTER messages so it's
            visible at the bottom right after the phase transition (the chat
            auto-scrolls to scrollHeight on every message change). */}
        {currentPhase === "research" && showResearch && !researchCompleted && (
          <div className="p-6">
            <div className="max-w-3xl mx-auto space-y-4">
              {planPhase === "idle" && (
                <div className="bg-surface border border-line rounded-2xl p-6 flex flex-col items-center gap-4">
                  <div className="text-center">
                    <div className="font-semibold text-fg">Ready to validate this problem?</div>
                    <p className="text-sm text-fg-muted mt-1">
                      We&apos;ll propose a plan across Reddit, X, YouTube, Hacker News, Product Hunt and the web. You can edit every agent before running.
                    </p>
                  </div>
                  <button
                    onClick={() => generatePlan("deep")}
                    className="px-5 py-2.5 rounded-xl bg-fg text-bg font-semibold text-sm hover:bg-fg/90 flex items-center gap-2"
                  >
                    <Icons.search className="w-4 h-4" />
                    Plan research
                  </button>
                </div>
              )}

              {planPhase === "planning" && (
                <div className="bg-surface border border-line rounded-2xl p-6 flex items-center gap-3">
                  <Icons.loading className="w-5 h-5 animate-spin text-primary" />
                  <span className="text-fg-secondary">
                    Generating a research plan from the catalog…
                  </span>
                </div>
              )}

              {planPhase === "editor" && draftRun && (
                <ResearchPlanEditor
                  run={draftRun}
                  onRunChange={setDraftRun}
                  onStart={startRun}
                  onCancel={() => {
                    setDraftRun(null);
                    setPlanPhase("idle");
                  }}
                  onRegeneratePlan={async (mode) => {
                    await generatePlan(mode);
                  }}
                />
              )}

              {planPhase === "running" && runningRunId && (
                <ResearchRunning
                  runId={runningRunId}
                  initialRun={initialRunningRun ?? undefined}
                  onComplete={handleRunTerminal}
                  onFailed={handleRunTerminal}
                  onCancel={cancelRun}
                />
              )}

              {planPhase === "error" && (
                <div className="bg-error-muted border border-error/30 rounded-2xl p-4 flex items-center justify-between">
                  <div className="text-sm text-error">
                    {planError || "Something went wrong"}
                  </div>
                  <button
                    onClick={() => generatePlan("deep")}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-error text-white hover:bg-error/90"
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
          <div className="p-6">
            <div className="max-w-3xl mx-auto">
              <ResearchSummary
                title={savedReport.title || "Research Complete"}
                insights={savedReport.insights || []}
                topProblems={savedReport.topProblems || []}
                stats={{
                  totalSources: savedReport.stats.totalSources,
                  agentCount: savedReport.stats.agentCount || savedReport.agents.length,
                  totalTimeMs: savedReport.stats.totalTimeMs,
                }}
                onProblemClick={handleProblemClick}
                onViewFullReport={handleViewFullReport}
              />
            </div>
          </div>
        )}

        {/* Solution Finalization — Brief + Scoping fork at end of Level 5 */}
        {showSolutionFinale && project && (
          <div className="p-6">
            <div className="max-w-3xl mx-auto space-y-4">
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
                <div className="p-3 bg-error-muted border border-error/30 text-error rounded-xl text-sm flex items-center justify-between">
                  <span>{briefError}</span>
                  <button onClick={handleGenerateBrief} className="underline font-medium">
                    Retry
                  </button>
                </div>
              )}
              {backlogError && (
                <div className="p-3 bg-error-muted border border-error/30 text-error rounded-xl text-sm flex items-center justify-between">
                  <span>{backlogError}</span>
                  <button onClick={handleGenerateBacklog} className="underline font-medium">
                    Retry
                  </button>
                </div>
              )}
              {isGenerating === "brief" && !brief && (
                <div className="bg-surface border border-line rounded-2xl p-6 animate-pulse">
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
                <div className="bg-surface border border-line rounded-2xl p-6 animate-pulse">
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
              {backlog && (
                <ScopingWizard
                  backlog={backlog}
                  projectName={project.name}
                  projectId={project.id}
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
      </div>

      {/* Plan Research Button - appears in ideation when ready */}
      {currentPhase === "ideation" && messages.filter(m => m.phase === "ideation").length >= 4 && (
        <div className="px-6 py-3 border-t border-line/50 bg-primary-light">
          <div className="flex items-center justify-between max-w-3xl mx-auto">
            <div className="flex items-center gap-2 text-sm text-primary">
              <Icons.check className="w-4 h-4" />
              <span>Ready to research? Click to plan your research strategy.</span>
            </div>
            <button
              onClick={() => {
                const { setPhase, addMessage } = useProjectStore.getState();
                setPhase("research");
                // Bridge message so the user sees an explicit "next step" after
                // the transition card. Tagged with metadata.type === "bridge"
                // so it can be filtered once the research completes (it's
                // obsolete then — the recap takes over).
                addMessage(
                  "assistant",
                  "Research plan is set up below. Review the agents (Reddit, X, YouTube, Hacker News, Product Hunt, web), then click **Plan research** to draft it. You'll be able to edit every agent before running.",
                  { type: "bridge" },
                );
              }}
              className="px-4 py-2 bg-primary hover:bg-primary-hover text-primary-foreground rounded-lg font-medium text-sm transition-colors flex items-center gap-2"
            >
              <Icons.search className="w-4 h-4" />
              Plan Research
            </button>
          </div>
        </div>
      )}

      {/* Input */}
      <ChatInput
        onSend={onSendMessage}
        isLoading={isLoading}
        placeholder={
          currentPhase === "ideation"
            ? "Describe your idea..."
            : currentPhase === "research"
            ? "Ask about the research findings..."
            : "Document your insights..."
        }
      />
    </div>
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
    <div className="px-6 py-6">
      <div className="max-w-xl mx-auto">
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

        <div className="bg-bg-secondary border border-line rounded-xl py-4 px-6">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-primary-muted flex items-center justify-center shrink-0">
              <ToIcon className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-medium text-fg">
                {phaseConfig[toPhase].title}
              </p>
              <p className="text-xs text-fg-muted mt-0.5">{summary}</p>
            </div>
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
