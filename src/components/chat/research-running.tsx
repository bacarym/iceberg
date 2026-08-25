"use client";

import { useEffect, useRef, useState } from "react";
import { Icons } from "@/components/ui/icons";
import { getResearchRunValidationError } from "@/lib/research/validation";
import { countFoundResults, themesFromAgents } from "@/lib/research/theme-agents";
import { ResearchThemeBoard } from "./research-theme-board";
import type { ResearchRun } from "@/types";

interface ResearchRunningProps {
  runId: string;
  onComplete: (run: ResearchRun) => void;
  onFailed: (run: ResearchRun) => void;
  onCancel: () => Promise<void>;
  onPollingError: (message: string) => void;
  initialRun?: ResearchRun; // avoid first-paint delay
}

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

  const doneCount = run.agents.filter((agent) => agent.status === "done").length;
  const themes = themesFromAgents(run.agents);
  const tiktokRunning = run.agents.some(
    (agent) => agent.sourceId === "apify-tiktok" && agent.status === "running",
  );

  return (
    <div className="space-y-2">
      <ResearchThemeBoard
        phase={run.status === "done" || run.status === "partial" ? "completed" : "running"}
        themes={themes}
        stats={{
          results: countFoundResults(themes),
          sources: `${doneCount}/${run.agents.length} sources`,
          duration: `${Math.floor(elapsedSec / 60)}m ${elapsedSec % 60}s`,
        }}
      />
      {tiktokRunning ? (
        <p className="research-board-meta px-1">
          Multi-pass collection: discovery → comments → creator baselines · $5
          maximum actor charges
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="research-board-meta">
          You can navigate away — the run continues in the background.
        </p>
        <button
          type="button"
          onClick={handleCancel}
          disabled={cancelling}
          className="workspace-btn-danger disabled:opacity-60"
        >
          {cancelling ? (
            <Icons.loading className="w-3 h-3 animate-spin" />
          ) : null}
          Cancel run
        </button>
      </div>
    </div>
  );
}
