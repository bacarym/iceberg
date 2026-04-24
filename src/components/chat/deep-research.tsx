"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import type { ResearchProblem } from "@/types";

// Simple markdown renderer
function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split("\n");
  
  return (
    <div className="space-y-2">
      {lines.map((line, i) => {
        if (line.startsWith("### ")) {
          return <h3 key={i} className="text-base font-semibold text-zinc-900 dark:text-zinc-100 mt-4">{line.slice(4)}</h3>;
        }
        if (line.startsWith("## ")) {
          return <h2 key={i} className="text-lg font-bold text-zinc-900 dark:text-zinc-100 mt-6 mb-2">{line.slice(3)}</h2>;
        }
        if (line.startsWith("# ")) {
          return <h1 key={i} className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mb-4">{line.slice(2)}</h1>;
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return <li key={i} className="ml-4 text-zinc-700 dark:text-zinc-300 list-disc">{line.slice(2)}</li>;
        }
        if (/^\d+\.\s/.test(line)) {
          const text = line.replace(/^\d+\.\s/, "");
          return <li key={i} className="ml-4 text-zinc-700 dark:text-zinc-300 list-decimal">{text}</li>;
        }
        if (line.trim()) {
          const formatted = line
            .replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-zinc-900 dark:text-zinc-100">$1</strong>')
            .replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2" target="_blank" rel="noopener" class="text-blue-600 dark:text-blue-400 hover:underline">$1</a>')
            .replace(/\[(\d+)\]/g, '<sup class="text-blue-600 dark:text-blue-400 text-xs font-medium">[$1]</sup>');
          return <p key={i} className="text-zinc-700 dark:text-zinc-300 leading-relaxed" dangerouslySetInnerHTML={{ __html: formatted }} />;
        }
        return null;
      })}
    </div>
  );
}

interface AgentStatus {
  name: string;
  emoji: string;
  focus?: string;
  status: "pending" | "searching" | "analyzing" | "complete" | "error";
  sourcesCount: number;
  sources: { title: string; url: string; domain: string }[];
  analysis?: {
    intensity: number;
    summary: string;
    keyProblems: string[];
    patterns: string[];
  };
}

interface SavedReport {
  report: string;
  agents: Array<{
    name: string;
    emoji: string;
    sourcesCount: number;
    analysis?: {
      intensity: number;
      summary: string;
    };
  }>;
  topProblems: Array<{ name: string; score: number; reason: string }>;
  stats: { totalSources: number; totalTimeMs: number };
  completedAt: Date;
}

interface DeepResearchProps {
  topic: string;
  context?: string;
  targetAudience?: string;
  savedReport?: SavedReport; // Restored from store
  onResearchComplete: (data: {
    report: string;
    reportTitle?: string;
    agents: AgentStatus[];
    stats: { totalSources: number; totalTimeMs: number; agentCount?: number };
    topProblems?: ResearchProblem[];
    insights?: string[];
  }) => void;
}

type ResearchPhase = "idle" | "understanding" | "planning" | "awaiting-confirmation" | "searching" | "analyzing" | "cross-analyzing" | "writing" | "complete" | "error";

// Clarifying question from API
interface ClarifyingQuestion {
  id: string;
  question: string;
  placeholder?: string;
  required?: boolean;
}

// Research plan from intent analysis
interface ResearchPlan {
  intent: {
    domain: string;
    userType: string;
    problemFocus: string;
    keyEntities: string[];
    researchGoal: string;
  };
  clarifyingQuestions?: ClarifyingQuestion[];
  agents: Array<{
    name: string;
    emoji: string;
    focus: string;
    query: string;
  }>;
}

export function DeepResearch({ topic, context, savedReport, onResearchComplete }: DeepResearchProps) {
  // Initialize from saved report if available
  const [phase, setPhase] = useState<ResearchPhase>(savedReport ? "complete" : "idle");
  const [agents, setAgents] = useState<AgentStatus[]>(
    savedReport?.agents.map(a => ({
      name: a.name,
      emoji: a.emoji,
      status: "complete" as const,
      sourcesCount: a.sourcesCount,
      sources: [],
      analysis: a.analysis ? {
        intensity: a.analysis.intensity,
        summary: a.analysis.summary,
        keyProblems: [],
        patterns: [],
      } : undefined,
    })) || []
  );
  const [report, setReport] = useState<string>(savedReport?.report || "");
  const [error, setError] = useState<string | null>(null);
  const [timer, setTimer] = useState(savedReport ? Math.round(savedReport.stats.totalTimeMs / 1000) : 0);
  const [totalSources, setTotalSources] = useState(savedReport?.stats.totalSources || 0);
  const [expanded, setExpanded] = useState(true);
  const [agentCount, setAgentCount] = useState(savedReport?.agents.length || 0);
  
  // NEW: Research plan for confirmation
  const [researchPlan, setResearchPlan] = useState<ResearchPlan | null>(null);
  
  // NEW: Answers to clarifying questions
  const [questionAnswers, setQuestionAnswers] = useState<Record<string, string>>({});

  // Timer effect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (phase === "understanding" || phase === "planning" || phase === "searching" || phase === "analyzing" || phase === "cross-analyzing" || phase === "writing") {
      interval = setInterval(() => {
        setTimer((t) => t + 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [phase]);

  // Step 1: Get research plan for confirmation
  const startPlanning = async () => {
    setPhase("understanding");
    setTimer(0);
    setError(null);
    setReport("");
    setAgents([]);
    setResearchPlan(null);
    setQuestionAnswers({});

    try {
      // Call the planning API
      const response = await fetch("/api/research/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, context }),
      });

      if (!response.ok) {
        throw new Error("Planning failed");
      }

      const data = await response.json();
      
      // Store the plan with clarifying questions
      setResearchPlan({
        intent: data.intent,
        agents: data.agents,
        clarifyingQuestions: data.clarifyingQuestions || [],
      });
      
      // Show confirmation UI
      setPhase("awaiting-confirmation");
      
    } catch (err) {
      console.error("Planning error:", err);
      setError("Failed to generate research plan. Please try again.");
      setPhase("error");
    }
  };

  // Step 2: Execute research after confirmation
  const executeResearch = async () => {
    if (!researchPlan) return;
    
    // IMMEDIATELY show agents from the plan in "pending" state
    const plannedAgents: AgentStatus[] = researchPlan.agents.map((a: any) => ({
      name: a.name,
      emoji: a.emoji,
      focus: a.focus,
      status: "pending" as const,
      sourcesCount: 0,
      sources: [],
    }));
    
    setAgents(plannedAgents);
    setAgentCount(plannedAgents.length);
    setPhase("searching");

    // Build enhanced context with user's answers to clarifying questions
    const answersText = Object.entries(questionAnswers)
      .filter(([_, answer]) => answer.trim())
      .map(([id, answer]) => {
        const question = researchPlan.clarifyingQuestions?.find(q => q.id === id);
        return question ? `${question.question}: ${answer}` : null;
      })
      .filter(Boolean)
      .join("\n");
    
    const enhancedContext = [context, answersText].filter(Boolean).join("\n\nUser clarifications:\n");

    // Animate agents to "searching" state progressively
    for (let i = 0; i < plannedAgents.length; i++) {
      await new Promise((r) => setTimeout(r, 300 + Math.random() * 200));
      setAgents((prev) => prev.map((a, idx) => 
        idx === i ? { ...a, status: "searching" as const } : a
      ));
    }

    try {
      // Call the smart research API with enhanced context
      const response = await fetch("/api/research/smart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic, context: enhancedContext }),
      });

      if (!response.ok) {
        throw new Error("Research failed");
      }

      const data = await response.json();

      // Phase: Analyzing - progressively update each agent with real data
      setPhase("analyzing");
      setTotalSources(data.stats.totalSources);
      
      for (let i = 0; i < data.agents.length; i++) {
        await new Promise((r) => setTimeout(r, 400 + Math.random() * 300));
        setAgents((prev) => prev.map((a, idx) => 
          idx === i ? { 
            ...data.agents[i], 
            status: "analyzing" as const,
          } : a
        ));
      }
      
      // Mark agents as complete one by one
      for (let i = 0; i < data.agents.length; i++) {
        await new Promise((r) => setTimeout(r, 300 + Math.random() * 200));
        setAgents((prev) => prev.map((a, idx) => 
          idx === i ? { ...data.agents[i], status: "complete" as const } : a
        ));
      }

      // Phase: Cross-analyzing
      setPhase("cross-analyzing");
      await new Promise((r) => setTimeout(r, 1000));

      // Phase: Writing
      setPhase("writing");
      await new Promise((r) => setTimeout(r, 1500));

      // Complete
      setReport(data.report);
      setPhase("complete");

      onResearchComplete({
        report: data.report,
        reportTitle: data.reportTitle,
        agents: data.agents,
        stats: {
          totalSources: data.stats.totalSources,
          totalTimeMs: data.stats.totalTimeMs,
          agentCount: data.stats.agentCount,
        },
        topProblems: data.topProblems,
        insights: data.crossAnalysis?.insights || [],
      });
    } catch (err) {
      console.error("Research error:", err);
      setError("Research failed. Please try again.");
      setPhase("error");
    }
  };

  // Legacy function for backward compatibility
  const startResearch = startPlanning;

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  };

  const getPhaseLabel = () => {
    switch (phase) {
      case "understanding":
        return "Understanding your request...";
      case "planning":
        return "Planning specialized agents...";
      case "awaiting-confirmation":
        return "Review research plan";
      case "searching":
        return "Searching across sources...";
      case "analyzing":
        return "Agents analyzing findings...";
      case "cross-analyzing":
        return "Identifying patterns across agents...";
      case "writing":
        return "Writing comprehensive report...";
      case "complete":
        return "Deep research complete";
      case "error":
        return "Research failed";
      default:
        return "Ready to research";
    }
  };

  const getSourceFavicons = (sources: { domain: string }[]) => {
    const uniqueDomains = [...new Set(sources.map((s) => s.domain))].slice(0, 8);
    return uniqueDomains.map((domain) => (
      <img
        key={domain}
        src={`https://www.google.com/s2/favicons?domain=${domain}&sz=16`}
        alt={domain}
        className="w-4 h-4 rounded-sm"
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = "none";
        }}
      />
    ));
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div
        className="p-4 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
        onClick={() => phase !== "idle" && setExpanded(!expanded)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "w-3 h-3 rounded-full",
                phase === "idle" && "bg-zinc-300",
                phase === "understanding" && "bg-cyan-500 animate-pulse",
                phase === "planning" && "bg-amber-500 animate-pulse",
                phase === "awaiting-confirmation" && "bg-emerald-500",
                phase === "searching" && "bg-amber-500 animate-pulse",
                (phase === "analyzing" || phase === "cross-analyzing") && "bg-blue-500 animate-pulse",
                phase === "writing" && "bg-purple-500 animate-pulse",
                phase === "complete" && "bg-green-500",
                phase === "error" && "bg-red-500"
              )}
            />
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              {getPhaseLabel()}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {phase !== "idle" && agents.length > 0 && (
              <div className="flex items-center gap-1">
                {getSourceFavicons(agents.flatMap((a) => a.sources))}
              </div>
            )}

            {phase !== "idle" && (
              <div className="flex items-center gap-2 text-sm text-zinc-500">
                {totalSources > 0 && <span>{totalSources} sources</span>}
                <span>•</span>
                <span>{formatTime(timer)}</span>
              </div>
            )}

            {phase !== "idle" && (
              <motion.div animate={{ rotate: expanded ? 180 : 0 }}>
                <Icons.chevronDown className="w-4 h-4 text-zinc-400" />
              </motion.div>
            )}
          </div>
        </div>
      </div>

      {/* Content */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            {/* Idle - Start button */}
            {phase === "idle" && (
              <div className="p-6 pt-2 flex justify-center">
                <button
                  onClick={startPlanning}
                  className="px-6 py-3 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 rounded-xl font-medium hover:bg-zinc-800 dark:hover:bg-zinc-100 transition-colors flex items-center gap-2"
                >
                  <Icons.search className="w-4 h-4" />
                  Plan Research
                </button>
              </div>
            )}

            {/* Awaiting Confirmation - Show research plan */}
            {phase === "awaiting-confirmation" && researchPlan && (
              <div className="px-4 pb-4 space-y-4">
                {/* Intent Summary */}
                <div className="p-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-xl">
                  <div className="flex items-center gap-2 mb-3">
                    <Icons.check className="w-5 h-5 text-emerald-600" />
                    <span className="font-medium text-emerald-800 dark:text-emerald-200">
                      Research Plan Ready
                    </span>
                  </div>
                  
                  <div className="space-y-2 text-sm">
                    <div>
                      <span className="text-emerald-600 dark:text-emerald-400">Domain:</span>{" "}
                      <span className="text-emerald-900 dark:text-emerald-100">{researchPlan.intent.domain}</span>
                    </div>
                    <div>
                      <span className="text-emerald-600 dark:text-emerald-400">Target:</span>{" "}
                      <span className="text-emerald-900 dark:text-emerald-100">{researchPlan.intent.userType}</span>
                    </div>
                    <div>
                      <span className="text-emerald-600 dark:text-emerald-400">Focus:</span>{" "}
                      <span className="text-emerald-900 dark:text-emerald-100">{researchPlan.intent.problemFocus}</span>
                    </div>
                    {researchPlan.intent.keyEntities.length > 0 && (
                      <div>
                        <span className="text-emerald-600 dark:text-emerald-400">Key entities:</span>{" "}
                        <span className="text-emerald-900 dark:text-emerald-100">
                          {researchPlan.intent.keyEntities.join(", ")}
                        </span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-emerald-200 dark:border-emerald-700 mt-2">
                      <span className="text-emerald-600 dark:text-emerald-400">Goal:</span>{" "}
                      <span className="text-emerald-900 dark:text-emerald-100 italic">
                        {researchPlan.intent.researchGoal}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Clarifying Questions */}
                {researchPlan.clarifyingQuestions && researchPlan.clarifyingQuestions.length > 0 && (
                  <div className="p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl">
                    <div className="flex items-center gap-2 mb-3">
                      <Icons.message className="w-5 h-5 text-amber-600" />
                      <span className="font-medium text-amber-800 dark:text-amber-200">
                        Help us refine the research
                      </span>
                    </div>
                    
                    <div className="space-y-3">
                      {researchPlan.clarifyingQuestions.map((q) => (
                        <div key={q.id} className="space-y-1">
                          <label className="text-sm text-amber-800 dark:text-amber-200 flex items-center gap-1">
                            {q.question}
                            {q.required && <span className="text-red-500">*</span>}
                          </label>
                          <input
                            type="text"
                            placeholder={q.placeholder || "Your answer..."}
                            value={questionAnswers[q.id] || ""}
                            onChange={(e) => setQuestionAnswers(prev => ({
                              ...prev,
                              [q.id]: e.target.value
                            }))}
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-zinc-800 border border-amber-200 dark:border-amber-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Proposed Agents */}
                <div className="space-y-2">
                  <div className="text-sm font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-2">
                    <Icons.users className="w-4 h-4" />
                    Proposed Research Agents ({researchPlan.agents.length})
                  </div>
                  
                  {researchPlan.agents.map((agent, index) => (
                    <motion.div
                      key={agent.name}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.1 }}
                      className="p-3 bg-zinc-50 dark:bg-zinc-800/50 rounded-xl"
                    >
                      <div className="flex items-start gap-3">
                        <div className="text-xl w-8 h-8 flex items-center justify-center bg-white dark:bg-zinc-700 rounded-lg shadow-sm">
                          {agent.emoji}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm text-zinc-900 dark:text-zinc-100">
                            {agent.name}
                          </div>
                          <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                            {agent.focus}
                          </div>
                          <div className="text-xs text-zinc-400 dark:text-zinc-500 mt-1 font-mono truncate">
                            🔍 {agent.query}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-3 pt-2">
                  <button
                    onClick={executeResearch}
                    className="flex-1 px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium transition-colors flex items-center justify-center gap-2"
                  >
                    <Icons.check className="w-4 h-4" />
                    Confirm & Start Research
                  </button>
                  <button
                    onClick={() => {
                      setPhase("idle");
                      setResearchPlan(null);
                    }}
                    className="px-4 py-3 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 rounded-xl font-medium transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Understanding phase */}
            {phase === "understanding" && (
              <div className="px-4 pb-4">
                <div className="flex items-center gap-3 p-4 bg-cyan-50 dark:bg-cyan-900/20 border border-cyan-200 dark:border-cyan-800 rounded-xl">
                  <div className="w-8 h-8 flex items-center justify-center">
                    <Icons.loading className="w-5 h-5 text-cyan-600 animate-spin" />
                  </div>
                  <div>
                    <div className="font-medium text-cyan-800 dark:text-cyan-200">
                      Analyzing your research request...
                    </div>
                    <div className="text-sm text-cyan-600 dark:text-cyan-400">
                      Understanding the domain, user type, and what to look for
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Planning phase */}
            {phase === "planning" && (
              <div className="px-4 pb-4">
                <div className="flex items-center gap-3 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl">
                  <div className="w-8 h-8 flex items-center justify-center">
                    <Icons.loading className="w-5 h-5 text-amber-600 animate-spin" />
                  </div>
                  <div>
                    <div className="font-medium text-amber-800 dark:text-amber-200">
                      Creating specialized research agents...
                    </div>
                    <div className="text-sm text-amber-600 dark:text-amber-400">
                      Each agent will explore a different angle of your research
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* AI CoFounder style Agents list */}
            {(phase === "searching" || phase === "analyzing" || phase === "cross-analyzing" || phase === "writing" || phase === "complete") && agents.length > 0 && (
              <div className="px-4 pb-4 space-y-2">
                {agents.map((agent, index) => {
                  const isActive = agent.status === "searching" || agent.status === "analyzing";
                  
                  return (
                    <motion.div
                      key={agent.name}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.1, duration: 0.3 }}
                      className={cn(
                        "p-3 rounded-xl border transition-all duration-300",
                        isActive 
                          ? "bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-700 shadow-md" 
                          : agent.status === "complete"
                          ? "bg-emerald-50 dark:bg-emerald-900/10 border-emerald-200 dark:border-emerald-800"
                          : "bg-zinc-50 dark:bg-zinc-800/50 border-zinc-100 dark:border-zinc-700"
                      )}
                    >
                      <div className="flex items-start gap-3">
                        {/* Agent status indicator */}
                        <div className={cn(
                          "w-2 h-2 rounded-full mt-2 flex-shrink-0",
                          agent.status === "complete" && "bg-emerald-500",
                          agent.status === "analyzing" && "bg-blue-500 animate-pulse",
                          agent.status === "searching" && "bg-amber-500 animate-pulse",
                          agent.status === "pending" && "bg-zinc-300 dark:bg-zinc-600"
                        )} />
                        
                        {/* Agent info */}
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-sm text-zinc-900 dark:text-zinc-100">
                            {agent.name}
                          </div>
                          
                          {/* Status */}
                          <div className="flex items-center gap-2 mt-1">
                            {agent.status === "complete" ? (
                              <span className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                <Icons.check className="w-3 h-3" />
                                Complete
                              </span>
                            ) : agent.status === "analyzing" ? (
                              <span className="text-xs text-blue-600 dark:text-blue-400 flex items-center gap-1">
                                <Icons.loading className="w-3 h-3 animate-spin" />
                                Analyzing
                              </span>
                            ) : agent.status === "searching" ? (
                              <span className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                <Icons.loading className="w-3 h-3 animate-spin" />
                                Searching
                              </span>
                            ) : (
                              <span className="text-xs text-zinc-400 dark:text-zinc-500 flex items-center gap-1">
                                <Icons.loading className="w-3 h-3 animate-spin" />
                                Pending
                              </span>
                            )}
                          </div>
                          
                          {/* Sources count or status text */}
                          {agent.sourcesCount > 0 ? (
                            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                              {agent.sourcesCount} sources analyzed
                            </div>
                          ) : (agent.status === "pending" || agent.status === "searching") && agent.focus ? (
                            <div className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5 truncate">
                              {agent.focus}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
                
                {/* Document preview at the bottom when complete */}
                {phase === "complete" && report && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.3 }}
                    className="mt-4 p-3 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg"
                  >
                    <div className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      {report.match(/^#\s+(.+?)$/m)?.[1] || "Research Report"}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                      {report.replace(/^#.*$/gm, '').replace(/\*\*/g, '').trim().slice(0, 150)}...
                    </p>
                  </motion.div>
                )}
              </div>
            )}


            {/* Cross-analysis phase indicator */}
            {phase === "cross-analyzing" && (
              <div className="px-4 pb-4">
                <div className="p-3 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
                    <span className="text-sm text-zinc-700 dark:text-zinc-300">
                      Cross-analyzing patterns across {agents.length} agents...
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Writing indicator */}
            {phase === "writing" && (
              <div className="px-4 pb-4">
                <div className="p-3 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                    <span className="text-sm text-zinc-700 dark:text-zinc-300">
                      Writing report from {totalSources} sources...
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Report */}
            {phase === "complete" && report && (
              <div className="border-t border-zinc-200 dark:border-zinc-800">
                <div className="p-3 bg-zinc-50 dark:bg-zinc-800/30 flex items-center justify-between">
                  <span className="font-medium text-sm text-zinc-700 dark:text-zinc-300">
                    Research Report
                  </span>
                  <span className="text-xs text-zinc-500">
                    {agentCount} agents · {totalSources} sources · {formatTime(timer)}
                  </span>
                </div>
                <div className="p-4 max-h-[600px] overflow-y-auto">
                  <SimpleMarkdown content={report} />
                </div>
              </div>
            )}

            {/* Error */}
            {phase === "error" && (
              <div className="p-4">
                <div className="flex items-center gap-3 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl">
                  <Icons.error className="w-5 h-5 text-red-600" />
                  <div className="flex-1">
                    <div className="font-medium text-red-800 dark:text-red-200">
                      {error || "Research failed"}
                    </div>
                  </div>
                  <button
                    onClick={startResearch}
                    className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
                  >
                    Retry
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
