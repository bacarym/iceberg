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
}

export function ResearchPlanEditor({
  run,
  onRunChange,
  onStart,
  onCancel,
  isStarting,
}: ResearchPlanEditorProps) {
  const estimate = useMemo(() => estimateRunCost(run), [run]);
  const themes = useMemo(() => themesFromAgents(run.agents), [run.agents]);

  return (
    <ResearchThemeBoard
      phase="plan"
      themes={themes}
      stats={{
        cost: formatCost(estimate.totalCostUsd),
        duration: formatDuration(estimate.estimatedDurationSec),
      }}
      launchDisabled={isStarting}
      onLaunch={() => onStart(run)}
      onRefuse={onCancel}
      onMaxItemsChange={(_themeId, agentId, maxItems) =>
        onRunChange(applyMaxItemsToRun(run, agentId, maxItems))
      }
    />
  );
}
