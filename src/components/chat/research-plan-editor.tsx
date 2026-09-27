"use client";

import { useMemo } from "react";
import { ResearchThemeBoard } from "./research-theme-board";
import {
  applyMaxItemsToRun,
  themesFromAgents,
} from "@/lib/research/theme-agents";
import { estimateRunCost, formatCost, formatDuration } from "@/lib/research/cost-estimator";
import type { ResearchRun } from "@/types";

interface ResearchPlanEditorProps {
  run: ResearchRun;
  onRunChange: (next: ResearchRun) => void;
  onStart: (run: ResearchRun) => void;
  onCancel: () => void;
  onRegeneratePlan: (mode: "quick" | "deep") => Promise<void>;
  isRegenerating?: boolean;
  isStarting?: boolean;
  french?: boolean;
}

export function ResearchPlanEditor({
  run,
  onRunChange,
  onStart,
  onCancel,
  onRegeneratePlan,
  isRegenerating,
  isStarting,
  french = false,
}: ResearchPlanEditorProps) {
  const estimate = useMemo(() => estimateRunCost(run), [run]);
  const themes = useMemo(() => themesFromAgents(run.agents), [run.agents]);

  return (
    <div className="space-y-3">
      <p className="workspace-card-copy text-fg-muted">
        {french
          ? "Aucune recherche n’a encore été lancée. Ce plan décrit les signaux à collecter ; les idées d’apps seront formulées à partir des résultats."
          : "No research has started yet. This plan describes the signals to collect; app ideas will be developed from the results."}
      </p>
      <ResearchThemeBoard
        phase="plan"
        themes={themes}
        stats={{
          cost: formatCost(estimate.totalCostUsd),
          duration: formatDuration(estimate.estimatedDurationSec),
        }}
        launchDisabled={isStarting || isRegenerating}
        onLaunch={() => onStart(run)}
        onRefuse={onCancel}
        onMaxItemsChange={(_themeId, agentId, maxItems) =>
          onRunChange(applyMaxItemsToRun(run, agentId, maxItems))
        }
      />
      <details className="workspace-inset-row p-3">
        <summary className="cursor-pointer text-sm text-fg-secondary">
          {french ? "Voir les recherches prévues" : "View planned searches"}
        </summary>
        <ul className="mt-3 space-y-4">
          {run.agents.map((agent) => (
            <li key={agent.id} className="space-y-1 text-sm">
              <p className="font-medium">{agent.name}</p>
              <p className="break-words">{agent.query}</p>
              <p className="text-fg-muted">{agent.focus}</p>
            </li>
          ))}
        </ul>
      </details>
      <button type="button" className="workspace-btn-ghost" disabled={isStarting || isRegenerating} onClick={() => void onRegeneratePlan(run.mode)}>
        {french ? "Repréparer le plan" : "Regenerate plan"}
      </button>
    </div>
  );
}
