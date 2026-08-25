"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { useProjectStore } from "@/store/project-store";
import type { TikTokAssessment } from "@/types";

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
  tiktokAssessment?: TikTokAssessment;
  isTikTokOnly?: boolean;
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
  tiktokAssessment,
  isTikTokOnly = false,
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
      className="workspace-artifact"
    >
      {/* Go / No-Go Verdict */}
      {topProblem && signal && !isTikTokOnly && (
        <div
          id="research-verdict"
          className={cn("workspace-artifact-section", signal.bg)}
        >
          <div className="mb-3">
            <div className="flex items-center gap-2 mb-2">
              <Icons.target className="w-5 h-5 text-fg-secondary" />
              <h3 className="workspace-artifact-title">Research Verdict</h3>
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

          <p className="workspace-card-copy mb-3 text-fg-secondary">
            {topProblems.length} problem
            {topProblems.length !== 1 ? "s" : ""} found across{" "}
            {stats.totalSources} sources. Top problem:{" "}
            <span className="font-medium text-fg">{topProblem.problem}</span> at{" "}
            {topProblem.intensity}/10.
          </p>

          {topProblem.quote && (
            <blockquote className="workspace-card-copy mb-4 italic text-fg-secondary">
              &ldquo;{topProblem.quote}&rdquo;
            </blockquote>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setPhase("ideation")}
              className="workspace-btn-secondary"
            >
              Kill this idea
            </button>
            <button
              onClick={() => onProblemClick(topProblem)}
              className="workspace-btn-primary"
            >
              Pursue → Solution phase
            </button>
          </div>
        </div>
      )}

      {isTikTokOnly && tiktokAssessment && (
        <div
          id="research-verdict"
          className="workspace-artifact-section bg-primary-muted/20"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Icons.trending className="h-5 w-5 text-primary" />
            <h3 className="workspace-artifact-title">
              TikTok attention signal
            </h3>
            <span className="rounded-full border border-primary/20 bg-primary-muted px-2.5 py-0.5 text-xs font-semibold text-primary">
              {tiktokAssessment.evidenceLevel}
            </span>
          </div>
          <p className="workspace-card-copy mt-3 text-fg-secondary">
            This indicates attention and repetition on TikTok. It is not a
            product GO/NO-GO decision and does not prove conversion or
            retention.
          </p>
        </div>
      )}

      {/* Header */}
      <div className="workspace-artifact-header">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-primary">
              <Icons.check className="h-3.5 w-3.5 text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <h3 className="workspace-artifact-title">{title}</h3>
              <p className="workspace-list-card-meta">
                {stats.totalSources} sources • {stats.agentCount} agents •{" "}
                {Math.round(stats.totalTimeMs / 1000)}s
              </p>
            </div>
          </div>
          <button
            onClick={onViewFullReport}
            className="workspace-btn-ghost"
          >
            <Icons.document className="w-3 h-3" />
            Full Report
          </button>
        </div>
      </div>

      {tiktokAssessment && (
        <section
          aria-labelledby="tiktok-assessment-title"
          className="workspace-artifact-section"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4
              id="tiktok-assessment-title"
              className="workspace-artifact-title flex items-center gap-2"
            >
              <Icons.trending className="h-4 w-4 text-primary" />
              TikTok signal assessment
            </h4>
            <span className="rounded-full bg-primary-muted px-2 py-0.5 text-xs font-semibold text-primary">
              {tiktokAssessment.evidenceLevel}
            </span>
          </div>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <h5 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">
                Observed
              </h5>
              <ul className="mt-1.5 space-y-1 text-sm text-fg-secondary">
                {tiktokAssessment.observed.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h5 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">
                Interpreted
              </h5>
              <ul className="mt-1.5 space-y-1 text-sm text-fg-secondary">
                {tiktokAssessment.interpreted.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </div>
          </div>
          {(tiktokAssessment.contradictions.length > 0 ||
            tiktokAssessment.limitations.length > 0) && (
            <div className="mt-4 rounded-lg border border-warning/20 bg-warning-muted/50 p-3">
              <h5 className="text-xs font-semibold text-warning">
                Contradictions & limitations
              </h5>
              <ul className="mt-1 space-y-1 text-xs text-fg-secondary">
                {[
                  ...tiktokAssessment.contradictions,
                  ...tiktokAssessment.limitations,
                ].map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="workspace-inset-row mt-4 flex items-start gap-2 p-3">
            <Icons.target className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <p className="text-sm text-fg-secondary">
              <span className="font-semibold text-fg">Next test:</span>{" "}
              {tiktokAssessment.toTest}
            </p>
          </div>
        </section>
      )}

      {/* Key Insights */}
      <div className="workspace-artifact-section">
        <h4 className="workspace-artifact-title mb-2 flex items-center gap-2 text-fg-secondary">
          <Icons.sparkles className="w-4 h-4 text-amber-500" />
          Key Insights
        </h4>
        <ul className="space-y-1">
          {insights.slice(0, 3).map((insight, i) => (
            <li
              key={i}
              className="workspace-card-copy flex items-start gap-2 text-fg-muted"
            >
              <span className="text-amber-500 mt-1">•</span>
              <span>{insight}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Top Problems */}
      <div className="p-4">
        <h4 className="workspace-artifact-title mb-1 flex items-center gap-2 text-fg-secondary">
          <Icons.zap className="w-4 h-4 text-error" />
          Top 5 Problems
          <span className="text-xs text-fg-muted font-normal">
            {isTikTokOnly
              ? "(click to inspect evidence)"
              : "(click to see solutions)"}
          </span>
        </h4>

        {/* Synthesis paragraph */}
        {topProblem && (
          <p className="workspace-card-copy mb-4 italic text-fg-secondary">
            {isTikTokOnly ? (
              <>
                Across {stats.totalSources} TikTok items, the analysis found{" "}
                {totalMentions} attention data points. The most repeated theme
                is {topProblem.problem}.
              </>
            ) : (
              <>
                Across {stats.totalSources} sources, {stats.agentCount} agents
                found {totalMentions} data points. The strongest signal is{" "}
                {topProblem.problem} ({topProblem.intensity}/10) with{" "}
                {topProblem.mentions} mentions.
              </>
            )}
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
                  "workspace-list-card flex-col overflow-hidden p-0 transition-all",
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
                        <span className="text-[13px] font-semibold text-fg-muted">
                          #{index + 1}
                        </span>
                        <span className="workspace-list-card-title">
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
                        <p className="workspace-list-card-meta mt-1 line-clamp-2 italic">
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
                        {!isTikTokOnly &&
                          problem.solutions &&
                          problem.solutions.length > 0 && (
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
                        {!isTikTokOnly && (
                          <button
                            onClick={() => onProblemClick(problem)}
                            className="workspace-btn-primary mt-3 w-full"
                          >
                            <Icons.zap className="w-3 h-3" />
                            Explore this problem
                          </button>
                        )}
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
      <div className="border-t border-line bg-bg-secondary px-4 py-3">
        <p className="text-xs text-fg-muted text-center">
          {isTikTokOnly
            ? "TikTok findings are attention evidence. Validate intent before entering the Solution phase."
            : "💡 Click a problem to start ideation on that specific pain point"}
        </p>
      </div>
    </motion.div>
  );
}
