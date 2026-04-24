"use client";

import { useRef, useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { ChatMessage, TypingIndicator } from "./chat-message";
import { ChatInput } from "./chat-input";
import { DeepResearch } from "./deep-research";
import { ResearchSummary } from "./research-summary";
import { SolutionProgress } from "./solution-progress";
import { SolutionFinale } from "./solution-finale";
import { BriefPreview } from "./brief-preview";
import { ScopingWizard } from "./scoping-wizard";
import type { Backlog, Brief, Message, Phase, ResearchReport, ResearchProblem } from "@/types";
import { useProjectStore } from "@/store/project-store";

interface ChatPanelProps {
  messages: Message[];
  onSendMessage: (content: string) => void;
  isLoading?: boolean;
  currentPhase: Phase;
}

const phaseConfig: Record<Phase, { title: string; subtitle: string; mode: string }> = {
  ideation: {
    title: "Discover",
    subtitle: "Let's qualify your idea step by step",
    mode: "Qualification Mode",
  },
  research: {
    title: "Validate",
    subtitle: "Finding evidence that this problem is real",
    mode: "Analysis Mode",
  },
  solution: {
    title: "Solution",
    subtitle: "Design your product step by step",
    mode: "Solution Design Mode",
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
  const [showResearch, setShowResearch] = useState(false);
  
  const {
    getCurrentProject,
    topic,
    updateDocumentByTitle,
    addMessage,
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

  const phaseMessages = messages.filter((m) => m.phase === currentPhase);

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

  // Handle deep research completion with report
  const handleDeepResearchComplete = (data: {
    report: string;
    reportTitle?: string;
    agents: any[];
    stats: { totalSources: number; totalTimeMs: number; agentCount?: number };
    topProblems?: ResearchProblem[];
    insights?: string[];
  }) => {
    // Extract title from report if not provided
    const titleMatch = data.report.match(/^#\s+(.+?)$/m);
    const title = data.reportTitle || (titleMatch ? titleMatch[1] : "Research Report");

    // Save report to store for persistence with enriched data
    const reportToSave: ResearchReport = {
      report: data.report,
      title,
      agents: data.agents.map(a => ({
        name: a.name,
        emoji: a.emoji,
        sourcesCount: a.sourcesCount,
        analysis: a.analysis ? {
          intensity: a.analysis.intensity,
          summary: a.analysis.summary,
        } : undefined,
      })),
      insights: data.insights || [],
      topProblems: data.topProblems || [],
      stats: {
        totalSources: data.stats.totalSources,
        totalTimeMs: data.stats.totalTimeMs,
        agentCount: data.stats.agentCount || data.agents.length,
      },
      completedAt: new Date(),
    };
    setResearchReport(reportToSave);

    // Store full report in Document Panel
    updateDocumentByTitle("Research Report", [{
      id: Math.random().toString(36).slice(2),
      type: "text",
      value: data.report
    }]);

    // Extract sources from agents
    const allSources = data.agents.flatMap(a => a.sources || []);
    
    // Update communities with sources
    if (allSources.length > 0) {
      const sourcesText = allSources
        .slice(0, 10)
        .map(s => `${s.domain}: ${s.title}`)
        .join("\n");
      updateDocumentByTitle("Communities", [{
        id: Math.random().toString(36).slice(2),
        type: "text",
        value: sourcesText
      }]);
    }

    // Update validation level based on sources found
    const strength = data.stats.totalSources >= 15 ? "strong" : 
                     data.stats.totalSources >= 8 ? "medium" : "weak";
    const emoji = strength === "strong" ? "🟢" : strength === "medium" ? "🟡" : "🔴";
    
    updateDocumentByTitle("Validation Level", [{
      id: Math.random().toString(36).slice(2),
      type: "text",
      value: `${emoji} ${strength.charAt(0).toUpperCase() + strength.slice(1)} - ${data.stats.totalSources} sources analyzed`
    }]);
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

  const { targetAudience, problem, fullContext, researchTopic } = getQualificationData();

  return (
    <div className="flex flex-col h-full bg-bg">
      {/* Header */}
      <div className="px-6 py-4 border-b border-line/50 bg-bg">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center">
              <Icons.sparkles className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-fg">{config.title}</span>
                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
                  <span className="text-xs text-fg-muted">Active</span>
                </div>
              </div>
              <p className="text-xs text-fg-muted">{config.subtitle}</p>
            </div>
          </div>
          
          {/* Mode badge */}
          <div className="px-3 py-1.5 rounded-full bg-primary-muted">
            <span className="text-xs font-medium text-primary">{config.mode}</span>
          </div>
        </div>
        
        {/* Solution Progress Indicator */}
        {currentPhase === "solution" && (
          <div className="mt-3">
            <SolutionProgress 
              currentLevel={currentLevel} 
              completedLevels={completedLevels} 
            />
          </div>
        )}
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {/* Empty state */}
        {phaseMessages.length === 0 && !showResearch && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-6"
          >
            <div className="max-w-xl mx-auto">
              <div className="bg-surface rounded-2xl border border-line p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-primary-muted flex items-center justify-center">
                    <Icons.loading className="w-4 h-4 text-primary animate-spin" />
                  </div>
                  <span className="text-sm text-fg-secondary">Starting conversation...</span>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* Deep Research component for research phase - for launching research */}
        {currentPhase === "research" && showResearch && !researchCompleted && (
          <div className="p-6">
            <div className="max-w-3xl mx-auto">
              <DeepResearch
                topic={researchTopic}
                context={fullContext}
                targetAudience={targetAudience}
                savedReport={savedReport}
                onResearchComplete={handleDeepResearchComplete}
              />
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

        {/* Messages */}
        <AnimatePresence mode="popLayout">
          {phaseMessages.map((message, index) => (
            <ChatMessage
              key={message.id}
              message={message}
              isLatest={index === phaseMessages.length - 1}
            />
          ))}
        </AnimatePresence>

        {isLoading && <TypingIndicator />}
      </div>

      {/* Start Research Button - appears in ideation when ready */}
      {currentPhase === "ideation" && messages.filter(m => m.phase === "ideation").length >= 4 && (
        <div className="px-6 py-3 border-t border-line/50 bg-emerald-50 dark:bg-emerald-900/20">
          <div className="flex items-center justify-between max-w-3xl mx-auto">
            <div className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
              <Icons.check className="w-4 h-4" />
              <span>Ready to research? Click to plan your research strategy.</span>
            </div>
            <button
              onClick={() => {
                const { setPhase } = useProjectStore.getState();
                setPhase("research");
              }}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium text-sm transition-colors flex items-center gap-2"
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
