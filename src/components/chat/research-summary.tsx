"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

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

export function ResearchSummary({
  title,
  insights,
  topProblems,
  stats,
  onProblemClick,
  onViewFullReport,
}: ResearchSummaryProps) {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const getIntensityColor = (intensity: number) => {
    if (intensity >= 8) return "bg-red-500";
    if (intensity >= 6) return "bg-orange-500";
    if (intensity >= 4) return "bg-yellow-500";
    return "bg-green-500";
  };

  const getIntensityBg = (intensity: number) => {
    if (intensity >= 8) return "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800";
    if (intensity >= 6) return "bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-800";
    return "bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-800";
  };

  const toggleExpand = (index: number) => {
    setExpandedIndex(expandedIndex === index ? null : index);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="p-4 bg-emerald-50 dark:bg-emerald-900/20 border-b border-emerald-200 dark:border-emerald-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center">
              <Icons.check className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="font-semibold text-emerald-900 dark:text-emerald-100">
                Research Complete
              </h3>
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                {stats.totalSources} sources • {stats.agentCount} agents • {Math.round(stats.totalTimeMs / 1000)}s
              </p>
            </div>
          </div>
          <button
            onClick={onViewFullReport}
            className="px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-800/50 rounded-lg transition-colors flex items-center gap-1"
          >
            <Icons.document className="w-3 h-3" />
            Full Report
          </button>
        </div>
      </div>

      {/* Key Insights */}
      <div className="p-4 border-b border-zinc-100 dark:border-zinc-800">
        <h4 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-2 flex items-center gap-2">
          <Icons.sparkles className="w-4 h-4 text-amber-500" />
          Key Insights
        </h4>
        <ul className="space-y-1">
          {insights.slice(0, 3).map((insight, i) => (
            <li key={i} className="text-sm text-zinc-600 dark:text-zinc-400 flex items-start gap-2">
              <span className="text-amber-500 mt-1">•</span>
              <span>{insight}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Top Problems */}
      <div className="p-4">
        <h4 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-3 flex items-center gap-2">
          <Icons.zap className="w-4 h-4 text-red-500" />
          Top 5 Problems
          <span className="text-xs text-zinc-400 font-normal">(click to see solutions)</span>
        </h4>
        
        <div className="space-y-2">
          {topProblems.slice(0, 5).map((problem, index) => {
            const isExpanded = expandedIndex === index;
            
            return (
              <motion.div
                key={index}
                layout
                className={cn(
                  "rounded-xl border overflow-hidden transition-all",
                  getIntensityBg(problem.intensity)
                )}
              >
                {/* Problem Header - clickable */}
                <button
                  onClick={() => toggleExpand(index)}
                  className="w-full p-3 text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-lg font-bold text-zinc-400">#{index + 1}</span>
                        <span className="font-medium text-sm text-zinc-900 dark:text-zinc-100">
                          {problem.problem}
                        </span>
                      </div>
                      
                      {/* Intensity bar */}
                      <div className="flex items-center gap-2 mb-1">
                        <div className="flex-1 h-2 bg-zinc-200 dark:bg-zinc-700 rounded-full overflow-hidden">
                          <div
                            className={cn("h-full rounded-full transition-all", getIntensityColor(problem.intensity))}
                            style={{ width: `${problem.intensity * 10}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 w-12">
                          {problem.intensity}/10
                        </span>
                      </div>
                      
                      {/* Quote preview - only when collapsed */}
                      {!isExpanded && problem.quote && (
                        <p className="text-xs text-zinc-500 dark:text-zinc-500 italic truncate">
                          "{problem.quote}"
                        </p>
                      )}
                    </div>
                    
                    {/* Mentions badge & arrow */}
                    <div className="flex flex-col items-end gap-1">
                      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                        {problem.mentions} mentions
                      </span>
                      <motion.div
                        animate={{ rotate: isExpanded ? 90 : 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <Icons.arrowRight className="w-4 h-4 text-zinc-400" />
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
                      <div className="px-3 pb-3 pt-0 border-t border-black/10 dark:border-white/10">
                        {/* Quote */}
                        {problem.quote && (
                          <div className="mt-3 p-2 bg-white/50 dark:bg-black/20 rounded-lg">
                            <p className="text-xs text-zinc-600 dark:text-zinc-400 italic">
                              "{problem.quote}"
                            </p>
                          </div>
                        )}

                        {/* Evidence */}
                        <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
                          <span className="font-medium">Evidence:</span> {problem.evidence}
                        </p>

                        {/* Solutions */}
                        {problem.solutions && problem.solutions.length > 0 && (
                          <div className="mt-3">
                            <h5 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-2 flex items-center gap-1">
                              <Icons.sparkles className="w-3 h-3" />
                              Actionable Solutions
                            </h5>
                            <ul className="space-y-1.5">
                              {problem.solutions.map((solution, sIdx) => (
                                <li 
                                  key={sIdx} 
                                  className="text-xs text-zinc-700 dark:text-zinc-300 flex items-start gap-2 p-2 bg-emerald-50 dark:bg-emerald-900/20 rounded-lg"
                                >
                                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">→</span>
                                  <span>{solution}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Action button */}
                        <button
                          onClick={() => onProblemClick(problem)}
                          className="mt-3 w-full py-2 px-3 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 rounded-lg text-xs font-medium hover:bg-zinc-800 dark:hover:bg-zinc-100 transition-colors flex items-center justify-center gap-2"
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
      <div className="px-4 py-3 bg-zinc-50 dark:bg-zinc-800/50 border-t border-zinc-100 dark:border-zinc-800">
        <p className="text-xs text-zinc-500 dark:text-zinc-400 text-center">
          💡 Click a problem to start ideation on that specific pain point
        </p>
      </div>
    </motion.div>
  );
}
