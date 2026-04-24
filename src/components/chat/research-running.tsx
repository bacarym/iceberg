"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type { PlannedAgent, ResearchRun, SourceId } from "@/types";

interface ResearchRunningProps {
  runId: string;
  onComplete: (run: ResearchRun) => void;
  onFailed: (run: ResearchRun) => void;
  onCancel: () => Promise<void>;
  initialRun?: ResearchRun; // avoid first-paint delay
}

const SOURCE_LABELS: Record<SourceId, string> = {
  "apify-reddit": "Reddit",
  "apify-twitter": "X/Twitter",
  "apify-youtube": "YouTube",
  "apify-producthunt": "Product Hunt",
  "hn-algolia": "Hacker News",
  tavily: "Tavily Web",
};

const STATUS_LABEL: Record<PlannedAgent["status"], string> = {
  pending: "Queued",
  running: "Running",
  done: "Done",
  error: "Error",
  skipped: "Skipped",
};

const STATUS_COLOR: Record<PlannedAgent["status"], string> = {
  pending: "bg-bg-secondary text-fg-muted",
  running: "bg-primary-muted text-primary animate-pulse",
  done: "bg-success-muted text-success",
  error: "bg-error-muted text-error",
  skipped: "bg-bg-secondary text-fg-muted",
};

const TERMINAL_STATUSES: ReadonlyArray<ResearchRun["status"]> = [
  "done",
  "failed",
  "partial",
  "cancelled",
];

export function ResearchRunning({
  runId,
  onComplete,
  onFailed,
  onCancel,
  initialRun,
}: ResearchRunningProps) {
  const [run, setRun] = useState<ResearchRun | null>(initialRun ?? null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const pollIntervalRef = useRef(2000);
  const lastUpdateRef = useRef<number>(Date.now());

  // Poll for run status with exponential backoff when no changes.
  useEffect(() => {
    let stopped = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      if (stopped) return;
      try {
        const res = await fetch(`/api/research/run/${runId}`);
        if (res.ok) {
          const next = (await res.json()) as ResearchRun;
          setRun((prev) => {
            const changed =
              !prev ||
              prev.status !== next.status ||
              prev.agents.some(
                (a, i) => a.status !== next.agents[i]?.status,
              );
            if (changed) {
              lastUpdateRef.current = Date.now();
              pollIntervalRef.current = 2000; // reset backoff on change
            } else if (Date.now() - lastUpdateRef.current > 10_000) {
              // No change for >10s — widen the interval (cap 10s).
              pollIntervalRef.current = Math.min(10_000, pollIntervalRef.current * 1.5);
            }
            return next;
          });

          if (TERMINAL_STATUSES.includes(next.status)) {
            if (next.status === "done" || next.status === "partial") {
              onComplete(next);
            } else {
              onFailed(next);
            }
            return;
          }
        }
      } catch {
        // transient — keep polling
      }
      if (!stopped) {
        timeoutId = setTimeout(poll, pollIntervalRef.current);
      }
    };

    poll();
    return () => {
      stopped = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [runId, onComplete, onFailed]);

  // Elapsed timer
  useEffect(() => {
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await onCancel();
    } finally {
      setCancelling(false);
    }
  };

  if (!run) {
    return (
      <div className="bg-surface border border-line rounded-2xl p-6 flex items-center gap-3">
        <Icons.loading className="w-5 h-5 animate-spin text-primary" />
        <span className="text-fg-muted">Initializing research run…</span>
      </div>
    );
  }

  const doneCount = run.agents.filter((a) => a.status === "done").length;
  const errorCount = run.agents.filter((a) => a.status === "error").length;
  const totalItems = run.agents.reduce(
    (sum, a) => sum + (a.result?.itemsCount ?? 0),
    0,
  );
  const progressPct = run.agents.length
    ? Math.round(((doneCount + errorCount) / run.agents.length) * 100)
    : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface border border-line rounded-2xl overflow-hidden shadow-sm"
    >
      <div className="p-4 border-b border-line">
        <div className="flex items-center justify-between mb-2">
          <div>
            <div className="text-xs font-medium text-primary uppercase tracking-wide">
              Research running
            </div>
            <div className="font-semibold text-fg truncate max-w-[500px]">
              {run.topic}
            </div>
          </div>
          <div className="flex items-center gap-3 text-sm text-fg-muted">
            <span>
              <strong className="text-fg">{doneCount}/{run.agents.length}</strong> done
            </span>
            <span>•</span>
            <span>
              <strong className="text-fg">{totalItems}</strong> items
            </span>
            <span>•</span>
            <span>{Math.floor(elapsedSec / 60)}m {elapsedSec % 60}s</span>
          </div>
        </div>
        <div className="h-2 bg-bg-secondary rounded-full overflow-hidden">
          <motion.div
            className={cn(
              "h-full rounded-full",
              progressPct === 100 ? "bg-success" : "bg-primary",
            )}
            initial={{ width: 0 }}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.4 }}
          />
        </div>
      </div>

      <div className="p-4 space-y-2 max-h-[500px] overflow-y-auto">
        {run.agents.map((agent) => {
          const itemsCount = agent.result?.itemsCount ?? 0;
          const fallback = agent.result?.fallbackUsed;
          return (
            <div
              key={agent.id}
              className={cn(
                "p-3 rounded-xl border transition-colors",
                agent.status === "running"
                  ? "border-primary/30 bg-primary-muted/10"
                  : agent.status === "error"
                    ? "border-error/30 bg-error-muted/20"
                    : "border-line",
              )}
            >
              <div className="flex items-start gap-3">
                <div className="text-xl w-8 h-8 flex items-center justify-center bg-bg-secondary rounded-lg shrink-0">
                  {agent.emoji}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <div className="font-medium text-fg text-sm">{agent.name}</div>
                    <span
                      className={cn(
                        "text-xs px-1.5 py-0.5 rounded font-medium",
                        STATUS_COLOR[agent.status],
                      )}
                    >
                      {STATUS_LABEL[agent.status]}
                    </span>
                    {fallback && (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-warning-muted text-warning font-medium">
                        via {SOURCE_LABELS[fallback]} fallback
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-fg-muted mt-0.5">
                    {SOURCE_LABELS[agent.sourceId]} · {agent.focus}
                  </div>
                  {agent.status === "done" && itemsCount > 0 && (
                    <div className="text-xs text-fg-muted mt-1">
                      {itemsCount} item{itemsCount > 1 ? "s" : ""} fetched
                      {agent.result?.durationMs &&
                        ` in ${(agent.result.durationMs / 1000).toFixed(1)}s`}
                    </div>
                  )}
                  {agent.status === "error" && agent.result?.error && (
                    <div className="text-xs text-error mt-1 truncate">
                      {agent.result.error}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-3 border-t border-line flex items-center justify-between bg-bg-secondary/30">
        <div className="text-xs text-fg-muted">
          You can navigate away — the run continues in the background.
        </div>
        <button
          onClick={handleCancel}
          disabled={cancelling}
          className="px-4 py-2 rounded-xl text-sm font-medium text-error hover:bg-error-muted disabled:opacity-60 flex items-center gap-1"
        >
          {cancelling ? (
            <Icons.loading className="w-3 h-3 animate-spin" />
          ) : null}
          ⛔ Cancel run
        </button>
      </div>
    </motion.div>
  );
}
