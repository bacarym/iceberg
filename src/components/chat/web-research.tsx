"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";

interface ResearchResult {
  title: string;
  url: string;
  snippet: string;
  relevanceScore: number;
  source: string;
}

interface ResearchAnalysis {
  painPoints: string[];
  sentiment: "negative" | "mixed" | "neutral";
  validationStrength: "strong" | "medium" | "weak";
}

interface WebResearchProps {
  targetAudience: string;
  problem: string;
  topic: string;
  onResearchComplete: (data: {
    results: ResearchResult[];
    analysis: ResearchAnalysis;
    answer?: string;
  }) => void;
}

export function WebResearch({ targetAudience, problem, topic, onResearchComplete }: WebResearchProps) {
  const [status, setStatus] = useState<"idle" | "searching" | "analyzing" | "complete" | "error">("idle");
  const [results, setResults] = useState<ResearchResult[]>([]);
  const [analysis, setAnalysis] = useState<ResearchAnalysis | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);

  const startResearch = async () => {
    setStatus("searching");
    setError(null);

    try {
      // Build search query from context
      const query = `${topic} ${targetAudience} ${problem || "problems frustrations complaints"}`;

      const response = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          targetAudience,
          problem,
          searchDepth: "advanced",
          maxResults: 10,
        }),
      });

      if (!response.ok) {
        throw new Error("Research API failed");
      }

      const data = await response.json();

      setStatus("analyzing");
      
      // Small delay to show analyzing state
      await new Promise(resolve => setTimeout(resolve, 500));

      setResults(data.results || []);
      setAnalysis(data.analysis || null);
      setAnswer(data.answer || null);
      setStatus("complete");

      // Notify parent
      onResearchComplete({
        results: data.results || [],
        analysis: data.analysis,
        answer: data.answer,
      });

    } catch (err) {
      console.error("Research error:", err);
      setError("Failed to complete research. Please try again.");
      setStatus("error");
    }
  };

  const getValidationColor = (strength: string) => {
    switch (strength) {
      case "strong": return "text-success bg-success-muted";
      case "medium": return "text-warning bg-warning-muted";
      case "weak": return "text-error bg-error-muted";
      default: return "text-fg-muted bg-bg-secondary";
    }
  };

  const getValidationEmoji = (strength: string) => {
    switch (strength) {
      case "strong": return "🟢";
      case "medium": return "🟡";
      case "weak": return "🔴";
      default: return "⚪";
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface border border-line rounded-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="p-4 border-b border-line/50 bg-bg-secondary/30">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={cn(
              "w-10 h-10 rounded-xl flex items-center justify-center",
              status === "complete" ? "bg-success-muted" : "bg-primary-muted"
            )}>
              {status === "searching" || status === "analyzing" ? (
                <Icons.loading className="w-5 h-5 text-primary animate-spin" />
              ) : status === "complete" ? (
                <Icons.check className="w-5 h-5 text-success" />
              ) : status === "error" ? (
                <Icons.error className="w-5 h-5 text-error" />
              ) : (
                <Icons.globe className="w-5 h-5 text-primary" />
              )}
            </div>
            <div>
              <h3 className="font-semibold text-fg text-sm">Web Research</h3>
              <p className="text-xs text-fg-muted">
                {status === "idle" && "Ready to search for validation signals"}
                {status === "searching" && "Searching communities & forums..."}
                {status === "analyzing" && "Analyzing pain points..."}
                {status === "complete" && `Found ${results.length} relevant sources`}
                {status === "error" && "Research failed"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {status === "idle" && (
              <button
                onClick={startResearch}
                className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:bg-primary-hover transition-all flex items-center gap-2"
              >
                <Icons.search className="w-4 h-4" />
                Start Research
              </button>
            )}

            {status === "complete" && (
              <button
                onClick={() => setExpanded(!expanded)}
                className="p-2 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors"
              >
                <motion.div animate={{ rotate: expanded ? 180 : 0 }}>
                  <Icons.chevronDown className="w-4 h-4" />
                </motion.div>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Progress bar */}
      {(status === "searching" || status === "analyzing") && (
        <div className="h-1 bg-bg-secondary">
          <motion.div
            className="h-full bg-primary"
            initial={{ width: "0%" }}
            animate={{ 
              width: status === "searching" ? "60%" : "90%" 
            }}
            transition={{ duration: 2, ease: "easeOut" }}
          />
        </div>
      )}

      {/* Error message */}
      {error && (
        <div className="p-4 bg-error-muted border-t border-error/20">
          <p className="text-sm text-error">{error}</p>
          <button
            onClick={startResearch}
            className="mt-2 text-sm text-error underline hover:no-underline"
          >
            Try again
          </button>
        </div>
      )}

      {/* Results */}
      <AnimatePresence>
        {status === "complete" && expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            {/* Analysis summary */}
            {analysis && (
              <div className="p-4 border-b border-line/50 bg-bg/50">
                <div className="flex items-center gap-4 flex-wrap">
                  {/* Validation strength */}
                  <div className={cn(
                    "px-3 py-1.5 rounded-full text-sm font-medium flex items-center gap-2",
                    getValidationColor(analysis.validationStrength)
                  )}>
                    <span>{getValidationEmoji(analysis.validationStrength)}</span>
                    <span>{analysis.validationStrength.charAt(0).toUpperCase() + analysis.validationStrength.slice(1)} validation</span>
                  </div>

                  {/* Sentiment */}
                  <div className="text-sm text-fg-muted">
                    Sentiment: <span className="text-fg font-medium">{analysis.sentiment}</span>
                  </div>

                  {/* Sources count */}
                  <div className="text-sm text-fg-muted">
                    <span className="text-fg font-medium">{results.length}</span> sources analyzed
                  </div>
                </div>

                {/* Pain points */}
                {analysis.painPoints.length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs font-medium text-fg-muted uppercase tracking-wider mb-2">
                      Key Pain Points Detected
                    </p>
                    <div className="space-y-1.5">
                      {analysis.painPoints.map((point, i) => (
                        <div key={i} className="flex items-start gap-2 text-sm">
                          <span className="text-primary mt-0.5">•</span>
                          <span className="text-fg-secondary">{point}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* AI Answer */}
            {answer && (
              <div className="p-4 border-b border-line/50 bg-primary-light/20">
                <p className="text-xs font-medium text-primary uppercase tracking-wider mb-2">
                  AI Summary
                </p>
                <p className="text-sm text-fg-secondary leading-relaxed">{answer}</p>
              </div>
            )}

            {/* Source list */}
            <div className="p-4">
              <p className="text-xs font-medium text-fg-muted uppercase tracking-wider mb-3">
                Sources
              </p>
              <div className="space-y-2 max-h-[300px] overflow-y-auto">
                {results.map((result, i) => (
                  <motion.a
                    key={i}
                    href={result.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="block p-3 rounded-xl bg-bg hover:bg-bg-secondary border border-line/50 hover:border-line transition-all group"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs text-fg-muted bg-bg-secondary px-2 py-0.5 rounded">
                            {result.source}
                          </span>
                          <span className="text-xs text-primary font-medium">
                            {result.relevanceScore}% relevant
                          </span>
                        </div>
                        <h4 className="font-medium text-sm text-fg group-hover:text-primary transition-colors line-clamp-1">
                          {result.title}
                        </h4>
                        <p className="text-xs text-fg-muted mt-1 line-clamp-2">
                          {result.snippet}
                        </p>
                      </div>
                      <Icons.externalLink className="w-4 h-4 text-fg-muted shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  </motion.a>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
