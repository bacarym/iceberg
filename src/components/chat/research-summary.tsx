"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";

interface Problem {
  problem: string;
  intensity: number;
  mentions: number;
  evidence: string;
  quote?: string;
  solutions?: string[];
}

interface ResearchSummaryProps {
  title: string;
  insights: string[];
  topProblems: Problem[];
  stats: {
    totalSources: number;
    agentCount: number;
    totalTimeMs: number;
  };
  onProblemClick: (problem: Problem) => void;
  onViewFullReport: () => void;
}

function getSignalLevel(intensity: number) {
  if (intensity >= 7)
    return {
      label: "Strong signal",
      color: "text-success",
      bg: "bg-success-muted",
      border: "border-success/30",
    };
  if (intensity >= 5)
    return {
      label: "Moderate signal",
      color: "text-warning",
      bg: "bg-warning-muted",
      border: "border-warning/30",
    };
  return {
    label: "Weak signal — consider killing this idea",
    color: "text-error",
    bg: "bg-error-muted",
    border: "border-error/30",
  };
}

export function ResearchSummary({
  title,
  insights,
  topProblems,
  stats,
  onProblemClick,
  onViewFullReport,
}: ResearchSummaryProps) {
  // Auto-expand the top problem so the user immediately sees evidence + the
  // "Explore this problem" CTA without having to discover the accordion.
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const setPhase = useProjectStore((s) => s.setPhase);

  const topProblem = topProblems[0] ?? null;
  const signal = topProblem ? getSignalLevel(topProblem.intensity) : null;
  const totalMentions = topProblems.reduce((sum, p) => sum + p.mentions, 0);

  const getIntensityColor = (intensity: number) => {
    if (intensity >= 8) return "bg-error";
    if (intensity >= 6) return "bg-warning";
    if (intensity >= 4) return "bg-warning/60";
    return "bg-success";
  };

  const getIntensityBg = (intensity: number) => {
    if (intensity >= 8) return "bg-error-muted border-error/20";
    if (intensity >= 6) return "bg-warning-muted border-warning/20";
    return "bg-warning-muted/50 border-warning/10";
  };

  const toggleExpand = (index: number) => {
    setExpandedIndex(expandedIndex === index ? null : index);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface border border-line rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Go / No-Go Verdict */}
      {topProblem && signal && (
        <div id="research-verdict" className={cn("p-6 border-b border-line", signal.bg)}>
          <div className="mb-3">
            <div className="flex items-center gap-2 mb-2">
              <Icons.target className="w-5 h-5 text-fg-secondary" />
              <h3 className="font-semibold text-fg">Research Verdict</h3>
            </div>
            <span
              className={cn(
                "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border",
                signal.color,
                signal.bg,
                signal.border,
              )}
            >
              {topProblem.intensity}/10 — {signal.label}
            </span>
          </div>

          <p className="text-sm text-fg-secondary mb-3">
            {topProblems.length} problem
            {topProblems.length !== 1 ? "s" : ""} found across{" "}
            {stats.totalSources} sources. Top problem:{" "}
            <span className="font-medium text-fg">{topProblem.problem}</span> at{" "}
            {topProblem.intensity}/10.
          </p>

          {topProblem.quote && (
            <blockquote className="text-sm text-fg-muted italic border-l-2 border-fg-muted/30 pl-3 mb-4">
              &ldquo;{topProblem.quote}&rdquo;
            </blockquote>
          )}

          <div className="flex items-center gap-3">
            <button
              onClick={() => setPhase("ideation")}
              className="px-4 py-2 text-sm font-medium text-fg-secondary border border-line rounded-lg hover:bg-bg-secondary transition-colors"
            >
              Kill this idea
            </button>
            <button
              onClick={() => onProblemClick(topProblem)}
              className="px-4 py-2 text-sm font-medium bg-fg text-bg rounded-lg hover:bg-fg/90 transition-colors"
            >
              Pursue → Solution phase
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="p-4 bg-primary-light border-b border-line">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
              <Icons.check className="w-4 h-4 text-primary-foreground" />
            </div>
            <div>
              <h3 className="font-semibold text-fg">Research Complete</h3>
              <p className="text-xs text-fg-secondary">
                {stats.totalSources} sources • {stats.agentCount} agents •{" "}
                {Math.round(stats.totalTimeMs / 1000)}s
              </p>
            </div>
          </div>
          <button
            onClick={onViewFullReport}
            className="px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary-muted rounded-lg transition-colors flex items-center gap-1"
          >
            <Icons.document className="w-3 h-3" />
            Full Report
          </button>
        </div>
      </div>

      {/* Key Insights */}
      <div className="p-4 border-b border-line">
        <h4 className="text-sm font-medium text-fg-secondary mb-2 flex items-center gap-2">
          <Icons.sparkles className="w-4 h-4 text-amber-500" />
          Key Insights
        </h4>
        <ul className="space-y-1">
          {insights.slice(0, 3).map((insight, i) => (
            <li
              key={i}
              className="text-sm text-fg-muted flex items-start gap-2"
            >
              <span className="text-amber-500 mt-1">•</span>
              <span>{insight}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Top Problems */}
      <div className="p-4">
        <h4 className="text-sm font-medium text-fg-secondary mb-1 flex items-center gap-2">
          <Icons.zap className="w-4 h-4 text-error" />
          Top 5 Problems
          <span className="text-xs text-fg-muted font-normal">
            (click to see solutions)
          </span>
        </h4>

        {/* Synthesis paragraph */}
        {topProblem && (
          <p className="text-sm text-fg-secondary italic mb-4">
            Across {stats.totalSources} sources, {stats.agentCount} agents found{" "}
            {totalMentions} data points. The strongest signal is{" "}
            {topProblem.problem} ({topProblem.intensity}/10) with{" "}
            {topProblem.mentions} mentions.
          </p>
        )}

        <div className="space-y-2">
          {topProblems.slice(0, 5).map((problem, index) => {
            const isExpanded = expandedIndex === index;

            return (
              <motion.div
                key={index}
                layout
                className={cn(
                  "rounded-xl border overflow-hidden transition-all",
                  getIntensityBg(problem.intensity),
                )}
              >
                {/* Problem Header - clickable */}
                <button
                  onClick={() => toggleExpand(index)}
                  className="w-full p-3 text-left hover:bg-bg-secondary transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-lg font-bold text-fg-muted">
                          #{index + 1}
                        </span>
                        <span className="font-medium text-sm text-fg">
                          {problem.problem}
                        </span>
                      </div>

                      {/* Intensity bar */}
                      <div className="flex items-center gap-2 mb-1">
                        <div className="flex-1 h-2 bg-bg-secondary rounded-full overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              getIntensityColor(problem.intensity),
                            )}
                            style={{ width: `${problem.intensity * 10}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold text-fg-muted w-12">
                          {problem.intensity}/10
                        </span>
                      </div>

                      {/* Quote preview - only when collapsed */}
                      {!isExpanded && problem.quote && (
                        <p className="text-xs text-fg-muted italic truncate">
                          &ldquo;{problem.quote}&rdquo;
                        </p>
                      )}
                    </div>

                    {/* Mentions badge & arrow */}
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-xs font-medium text-fg-muted">
                        {problem.mentions} mentions
                      </span>
                      <motion.div
                        animate={{ rotate: isExpanded ? 90 : 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <Icons.arrowRight className="w-4 h-4 text-fg-muted" />
                      </motion.div>
                    </div>
                  </div>
                </button>

                {/* Expanded Content */}
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="px-3 pb-3 pt-0 border-t border-line/50">
                        {/* Quote */}
                        {problem.quote && (
                          <div className="mt-3 p-2 bg-surface/50 rounded-lg">
                            <p className="text-xs text-fg-muted italic">
                              &ldquo;{problem.quote}&rdquo;
                            </p>
                          </div>
                        )}

                        {/* Evidence */}
                        <p className="mt-2 text-xs text-fg-muted">
                          <span className="font-medium">Evidence:</span>{" "}
                          {problem.evidence}
                        </p>

                        {/* Solutions */}
                        {problem.solutions && problem.solutions.length > 0 && (
                          <div className="mt-3">
                            <h5 className="text-xs font-semibold text-primary mb-2 flex items-center gap-1">
                              <Icons.sparkles className="w-3 h-3" />
                              Actionable Solutions
                            </h5>
                            <ul className="space-y-1.5">
                              {problem.solutions.map((solution, sIdx) => (
                                <li
                                  key={sIdx}
                                  className="text-xs text-fg-secondary flex items-start gap-2 p-2 bg-primary-light rounded-lg"
                                >
                                  <span className="text-primary font-bold">
                                    →
                                  </span>
                                  <span>{solution}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Action button */}
                        <button
                          onClick={() => onProblemClick(problem)}
                          className="mt-3 w-full py-2 px-3 bg-fg text-bg rounded-lg text-xs font-medium hover:bg-fg/90 transition-colors flex items-center justify-center gap-2"
                        >
                          <Icons.zap className="w-3 h-3" />
                          Explore this problem
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="px-4 py-3 bg-bg-secondary border-t border-line">
        <p className="text-xs text-fg-muted text-center">
          💡 Click a problem to start ideation on that specific pain point
        </p>
      </div>
    </motion.div>
  );
}
