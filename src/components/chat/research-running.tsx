"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { getResearchRunValidationError } from "@/lib/research/validation";
import { ResearchModelBadge } from "./research-model-selector";
import type { PlannedAgent, ResearchRun, SourceId } from "@/types";

interface ResearchRunningProps {
  runId: string;
  onComplete: (run: ResearchRun) => void;
  onFailed: (run: ResearchRun) => void;
  onCancel: () => Promise<void>;
  onPollingError: (message: string) => void;
  initialRun?: ResearchRun; // avoid first-paint delay
}

const SOURCE_LABELS: Record<SourceId, string> = {
  "apify-reddit": "Reddit",
  "apify-twitter": "X/Twitter",
  "apify-youtube": "YouTube",
  "apify-producthunt": "Product Hunt",
  "apify-tiktok": "TikTok",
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

const POLLING_ERROR =
  "We couldn't read this research run. Return to planning and try again.";

export function ResearchRunning({
  runId,
  onComplete,
  onFailed,
  onCancel,
  onPollingError,
  initialRun,
}: ResearchRunningProps) {
  const [run, setRun] = useState<ResearchRun | null>(initialRun ?? null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [pollingError, setPollingError] = useState<{
    runId: string;
    message: string;
  } | null>(null);
  const pollIntervalRef = useRef(2000);
  const lastUpdateRef = useRef<number>(Date.now());
  const activePollingError =
    pollingError?.runId === runId ? pollingError.message : null;

  // Poll for run status with exponential backoff when no changes.
  useEffect(() => {
    let stopped = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const stopWithPollingError = () => {
      stopped = true;
      setPollingError({ runId, message: POLLING_ERROR });
    };

    const scheduleNextPoll = () => {
      if (!stopped) {
        timeoutId = setTimeout(poll, pollIntervalRef.current);
      }
    };

    const poll = async () => {
      if (stopped) return;
      let res: Response;
      try {
        res = await fetch(`/api/research/run/${runId}`);
      } catch {
        scheduleNextPoll();
        return;
      }

      if (!res.ok) {
        stopWithPollingError();
        return;
      }

      let payload: unknown;
      try {
        payload = await res.json();
      } catch {
        stopWithPollingError();
        return;
      }
      if (
        getResearchRunValidationError(payload) ||
        (payload as ResearchRun).id !== runId
      ) {
        stopWithPollingError();
        return;
      }

      const next = payload as ResearchRun;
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
          pollIntervalRef.current = Math.min(
            10_000,
            pollIntervalRef.current * 1.5,
          );
        }
        return next;
      });

      if (TERMINAL_STATUSES.includes(next.status)) {
        stopped = true;
        if (next.status === "done" || next.status === "partial") {
          onComplete(next);
        } else {
          onFailed(next);
        }
        return;
      }
      scheduleNextPoll();
    };

    poll();
    return () => {
      stopped = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [runId, onComplete, onFailed]);

  // Elapsed timer
  useEffect(() => {
    if (activePollingError) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [activePollingError]);

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await onCancel();
    } finally {
      setCancelling(false);
    }
  };

  if (activePollingError) {
    return (
      <div
        role="alert"
        className="workspace-inset-row border-error/30 bg-error-muted p-4"
      >
        <div className="flex items-start gap-3">
          <Icons.error className="mt-0.5 h-5 w-5 shrink-0 text-error" />
          <div className="flex-1">
            <p className="text-sm font-medium text-error">
              {activePollingError}
            </p>
            <button
              type="button"
              onClick={() => onPollingError(activePollingError)}
              className="mt-3 rounded-lg bg-error px-3 py-1.5 text-xs font-medium text-white hover:bg-error/90"
            >
              Return to planning
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!run) {
    return (
      <div className="workspace-inset-row flex items-center gap-3 p-4">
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
      className="workspace-artifact"
    >
      <div className="workspace-artifact-header">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-2">
          <div>
            <div className="text-xs font-medium text-primary uppercase tracking-wide">
              Research running
            </div>
            <div className="workspace-artifact-title">
              {run.topic}
            </div>
            <ResearchModelBadge modelId={run.modelId} className="mt-2" />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[13px] text-fg-muted">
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
          const tiktokFacts = agent.result?.tiktokSignalFacts;
          return (
            <div
              key={agent.id}
              className={cn(
                "workspace-list-card transition-colors",
                agent.status === "running"
                  ? "border-primary/30 bg-primary-muted/10"
                  : agent.status === "error"
                    ? "border-error/30 bg-error-muted/20"
                    : "border-line",
              )}
            >
              <div className="flex items-start gap-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--workspace-inset)] text-sm">
                  {agent.emoji}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="workspace-list-card-title">{agent.name}</div>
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
                  {agent.sourceId === "apify-tiktok" &&
                    agent.status === "running" && (
                      <div className="mt-2 rounded-md border border-line bg-bg-secondary/50 px-2.5 py-2 text-xs text-fg-secondary">
                        Multi-pass collection: discovery → comments → creator
                        baselines · $5 maximum actor charges
                      </div>
                    )}
                  {agent.sourceId === "apify-tiktok" && tiktokFacts && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-primary-muted px-2 py-0.5 font-medium text-primary">
                        {tiktokFacts.evidenceLevel} attention signal
                      </span>
                      <span className="text-fg-muted">
                        {tiktokFacts.videosObserved} videos ·{" "}
                        {tiktokFacts.independentCreators} creators
                      </span>
                      {(tiktokFacts.partial ||
                        !tiktokFacts.nativeMetricsAvailable) && (
                        <span className="rounded-full bg-warning-muted px-2 py-0.5 font-medium text-warning">
                          {tiktokFacts.nativeMetricsAvailable
                            ? "Partial enrichment"
                            : "Native metrics unavailable"}
                        </span>
                      )}
                    </div>
                  )}
                  {agent.sourceId === "apify-tiktok" &&
                    agent.result?.warnings &&
                    agent.result.warnings.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-warning">
                        {agent.result.warnings.slice(0, 3).map((warning) => (
                          <li key={warning}>⚠ {warning}</li>
                        ))}
                      </ul>
                    )}
                  {agent.status === "error" && agent.result?.error && (
                    <div className="mt-1 break-words text-xs text-error">
                      {agent.result.error}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-bg-secondary/30 p-3">
        <div className="text-xs text-fg-muted">
          You can navigate away — the run continues in the background.
        </div>
        <button
          onClick={handleCancel}
          disabled={cancelling}
          className="workspace-btn-danger disabled:opacity-60"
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
