"use client";

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { AGENT_CATALOG } from "@/lib/research/catalog";
import {
  createCatalogTikTokQueryPlan,
  updateTikTokQueryText,
} from "@/lib/research/tiktok-query-plan";
import { ResearchModelBadge } from "./research-model-selector";
import {
  estimateRunCost,
  formatCost,
  formatDuration,
} from "@/lib/research/cost-estimator";
import type {
  AgentDefinition,
  PlannedAgent,
  ResearchRun,
  SourceId,
} from "@/types";

interface ResearchPlanEditorProps {
  run: ResearchRun;
  onRunChange: (next: ResearchRun) => void;
  onStart: (run: ResearchRun) => void;
  onCancel: () => void;
  onRegeneratePlan: (mode: "quick" | "deep") => Promise<void>;
  isRegenerating?: boolean;
  isStarting?: boolean;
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

const TIKTOK_LANE_LABELS = {
  pain: "Pain",
  desire: "Desire",
  workaround: "Workaround",
  "purchase-intent": "Purchase intent",
  contradiction: "Contradiction",
} as const;

function newAgentId(): string {
  return `ag_${Math.random().toString(36).slice(2, 10)}`;
}

function fromCatalog(def: AgentDefinition, topic: string): PlannedAgent {
  return {
    id: newAgentId(),
    agentDefId: def.id,
    name: def.name,
    emoji: def.emoji,
    sourceId: def.sourceId,
    query: def.queryTemplate.replace(/\{topic\}/g, topic),
    focus: def.description,
    sourceParamsOverride: { ...def.sourceParams },
    tiktokQueryPlan:
      def.sourceId === "apify-tiktok"
        ? createCatalogTikTokQueryPlan(topic)
        : undefined,
    status: "pending",
    addedAt: new Date().toISOString(),
  };
}

export function ResearchPlanEditor({
  run,
  onRunChange,
  onStart,
  onCancel,
  onRegeneratePlan,
  isRegenerating,
  isStarting,
}: ResearchPlanEditorProps) {
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [confirmModeChange, setConfirmModeChange] = useState<"quick" | "deep" | null>(null);

  const estimate = useMemo(() => estimateRunCost(run), [run]);
  const availableToAdd = useMemo(() => {
    const planIds = new Set(run.agents.map((a) => a.agentDefId));
    return AGENT_CATALOG.filter(
      (def) =>
        !planIds.has(def.id) &&
        (!def.availableModes || def.availableModes.includes(run.mode)),
    );
  }, [run.agents, run.mode]);

  const editingAgent = run.agents.find((a) => a.id === editingAgentId);
  const hasTikTokAgent = run.agents.some(
    (agent) => agent.sourceId === "apify-tiktok",
  );
  const hasInvalidTikTokPlan = run.agents.some(
    (agent) =>
      agent.sourceId === "apify-tiktok" &&
      (agent.tiktokQueryPlan?.queries.length !== 5 ||
        agent.tiktokQueryPlan.queries.some((query) => !query.text.trim())),
  );

  const updateAgent = (id: string, patch: Partial<PlannedAgent>) => {
    onRunChange({
      ...run,
      agents: run.agents.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    });
  };

  const removeAgent = (id: string) => {
    onRunChange({
      ...run,
      agents: run.agents.filter((a) => a.id !== id),
    });
    if (editingAgentId === id) setEditingAgentId(null);
  };

  const addFromCatalog = (def: AgentDefinition) => {
    onRunChange({
      ...run,
      agents: [...run.agents, fromCatalog(def, run.topic)],
    });
    setAddModalOpen(false);
  };

  const handleModeToggle = (target: "quick" | "deep") => {
    if (target === run.mode) return;
    // If user has edited the plan, confirm before regenerating
    const userEdited = run.agents.length === 0 || run.agents.some((a) => a.sourceParamsOverride);
    if (userEdited) {
      setConfirmModeChange(target);
    } else {
      onRegeneratePlan(target);
    }
  };

  const confirmRegenerate = () => {
    if (!confirmModeChange) return;
    const target = confirmModeChange;
    setConfirmModeChange(null);
    onRegeneratePlan(target);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="workspace-artifact"
    >
      {/* Header */}
      <div className="workspace-artifact-header flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-xs font-medium text-primary uppercase tracking-wide">
            Research plan
          </div>
          <div className="workspace-artifact-title">
            {run.topic}
          </div>
          <ResearchModelBadge modelId={run.modelId} className="mt-2" />
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-line bg-bg-secondary p-1 text-xs self-start">
          <button
            onClick={() => handleModeToggle("quick")}
            disabled={isRegenerating}
            className={cn(
              "px-3 py-1.5 rounded-lg font-medium transition-colors",
              run.mode === "quick"
                ? "bg-surface shadow-sm text-fg"
                : "text-fg-muted hover:text-fg",
            )}
          >
            ⚡ Quick
          </button>
          <button
            onClick={() => handleModeToggle("deep")}
            disabled={isRegenerating}
            className={cn(
              "px-3 py-1.5 rounded-lg font-medium transition-colors",
              run.mode === "deep"
                ? "bg-surface shadow-sm text-fg"
                : "text-fg-muted hover:text-fg",
            )}
          >
            🔬 Deep
          </button>
        </div>
      </div>

      {/* Estimate line */}
      <div className="flex flex-col items-start gap-2 border-b border-line bg-bg-secondary/40 px-4 py-3 text-[13px] leading-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-fg-secondary sm:gap-4">
          <span>
            <strong className="text-fg">{run.agents.length}</strong> agent
            {run.agents.length !== 1 ? "s" : ""}
          </span>
          <span className="text-fg-muted">•</span>
          <span>
            <strong className="text-fg">
              {formatDuration(estimate.estimatedDurationSec)}
            </strong>{" "}
            wall-clock
          </span>
          <span className="text-fg-muted">•</span>
          <span>
            <strong className="text-fg">
              {formatCost(estimate.totalCostUsd)}
            </strong>{" "}
            est.
          </span>
        </div>
        {hasTikTokAgent ? (
          <span className="text-xs text-warning font-medium">
            TikTok actor charges capped at $5
          </span>
        ) : estimate.totalCostUsd > 2 ? (
          <span className="text-xs text-warning font-medium">
            ⚠ Above $2 — consider reducing
          </span>
        ) : null}
      </div>

      {/* Agent cards */}
      <div className="p-4 space-y-2 max-h-[500px] overflow-y-auto">
        {run.agents.length === 0 && (
          <div className="text-center py-8 text-fg-muted">
            No agents in this plan yet. Add one from the catalog below.
          </div>
        )}
        {run.agents.map((agent) => {
          const perAgent = estimate.perAgent.find((e) => e.agentId === agent.id);
          return (
            <div
              key={agent.id}
              className="workspace-list-card group transition-colors hover:border-line-hover"
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--workspace-inset)] text-sm">
                  {agent.emoji}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="workspace-list-card-title">{agent.name}</div>
                    <span className="text-xs px-1.5 py-0.5 rounded bg-bg-secondary text-fg-muted">
                      {SOURCE_LABELS[agent.sourceId]}
                    </span>
                  </div>
                  <div className="workspace-list-card-meta mt-0.5">
                    {agent.focus}
                  </div>
                  <div className="mt-2 break-words rounded-[8px] border border-line/50 bg-bg-secondary/60 px-2 py-1 font-mono text-xs text-fg-secondary">
                    🔍 {agent.query}
                  </div>
                  {agent.sourceId === "apify-tiktok" &&
                    agent.tiktokQueryPlan && (
                      <div className="mt-3 grid gap-2">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-fg-secondary">
                            Five intent lanes
                          </span>
                          <span className="text-[11px] text-fg-muted">
                            Recent + durable discovery
                          </span>
                        </div>
                        {agent.tiktokQueryPlan.queries.map((query) => (
                          <label
                            key={query.id}
                            className="grid gap-1 sm:grid-cols-[110px_minmax(0,1fr)] sm:items-center"
                          >
                            <span className="text-[11px] font-medium text-fg-muted">
                              {TIKTOK_LANE_LABELS[query.lane]}
                            </span>
                            <input
                              aria-label={`${TIKTOK_LANE_LABELS[query.lane]} query`}
                              defaultValue={query.text}
                              onBlur={(event) => {
                                const text = event.currentTarget.value.trim();
                                if (!text) {
                                  event.currentTarget.value = query.text;
                                  return;
                                }
                                updateAgent(agent.id, {
                                  tiktokQueryPlan: updateTikTokQueryText(
                                    agent.tiktokQueryPlan!,
                                    query.id,
                                    text,
                                  ),
                                });
                              }}
                              className="workspace-field"
                            />
                          </label>
                        ))}
                      </div>
                    )}
                  {perAgent && (
                    <div className="mt-1.5 text-xs text-fg-muted">
                      {formatDuration(perAgent.durationSec)} · {formatCost(perAgent.costUsd)}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
                  <button
                    onClick={() => setEditingAgentId(agent.id)}
                    className="workspace-icon-button text-fg-muted hover:text-fg"
                    title="Edit query"
                  >
                    ✏
                  </button>
                  <button
                    onClick={() => removeAgent(agent.id)}
                    className="workspace-icon-button text-fg-muted hover:text-error"
                    title="Remove"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add row */}
      <div className="flex items-center gap-2 border-t border-line p-3">
        <button
          onClick={() => setAddModalOpen(true)}
          disabled={availableToAdd.length === 0}
          className="workspace-btn-secondary flex-1 disabled:opacity-40"
        >
          + Add agent from catalog {availableToAdd.length === 0 ? "(all added)" : `(${availableToAdd.length} available)`}
        </button>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-line bg-bg-secondary/30 p-3">
        <button
          onClick={onCancel}
          className="workspace-btn-ghost"
        >
          Cancel
        </button>
        <button
          onClick={() => onStart(run)}
          disabled={
            run.agents.length === 0 || hasInvalidTikTokPlan || isStarting
          }
          className="workspace-btn-primary"
        >
          {isStarting ? (
            <>
              <Icons.loading className="w-4 h-4 animate-spin" /> Starting…
            </>
          ) : (
            <>🚀 Run research →</>
          )}
        </button>
      </div>

      {/* Add agent modal */}
      <AnimatePresence>
        {addModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm p-4"
            onClick={() => setAddModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="workspace-dialog max-h-[80vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-semibold text-fg mb-1">Add an agent</h3>
              <p className="text-sm text-fg-muted mb-4">
                Pick from the catalog. Agents already in your plan are hidden.
              </p>
              <div className="space-y-2">
                {availableToAdd.length === 0 && (
                  <div className="text-fg-muted text-sm text-center py-4">
                    All catalog agents are already in your plan.
                  </div>
                )}
                {availableToAdd.map((def) => (
                  <button
                    key={def.id}
                    onClick={() => addFromCatalog(def)}
                    className="workspace-list-card w-full text-left transition-colors hover:border-primary hover:bg-primary-muted/20"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-[var(--workspace-inset)] text-sm">
                        {def.emoji}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="workspace-list-card-title">
                          {def.name}{" "}
                          <span className="text-xs text-fg-muted ml-1">
                            · {SOURCE_LABELS[def.sourceId]}
                          </span>
                        </div>
                        <div className="text-xs text-fg-muted mt-0.5">
                          {def.description}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              <button
                onClick={() => setAddModalOpen(false)}
                className="workspace-btn-ghost mt-4 w-full"
              >
                Close
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit agent modal */}
      <AnimatePresence>
        {editingAgent && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm p-4"
            onClick={() => setEditingAgentId(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="workspace-dialog"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-semibold text-fg mb-1">
                Edit {editingAgent.emoji} {editingAgent.name}
              </h3>
              <p className="text-sm text-fg-muted mb-4">
                Source: <strong>{SOURCE_LABELS[editingAgent.sourceId]}</strong>
              </p>
              <label className="block text-xs font-medium text-fg-muted mb-1">
                Query
              </label>
              <textarea
                value={editingAgent.query}
                onChange={(e) =>
                  updateAgent(editingAgent.id, { query: e.target.value })
                }
                rows={3}
                className="workspace-field mb-3 font-mono"
              />
              <label className="block text-xs font-medium text-fg-muted mb-1">
                Focus (what the agent should look for)
              </label>
              <textarea
                value={editingAgent.focus}
                onChange={(e) =>
                  updateAgent(editingAgent.id, { focus: e.target.value })
                }
                rows={2}
                className="workspace-field mb-3 text-fg-secondary"
              />
              <label className="block text-xs font-medium text-fg-muted mb-1">
                Max items
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={
                  (editingAgent.sourceParamsOverride?.maxItems as number) ?? 10
                }
                onChange={(e) =>
                  updateAgent(editingAgent.id, {
                    sourceParamsOverride: {
                      ...editingAgent.sourceParamsOverride,
                      maxItems: Math.max(1, Math.min(100, Number(e.target.value))),
                    },
                  })
                }
                className="workspace-field mb-4 w-24"
              />
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setEditingAgentId(null)}
                  className="workspace-btn-ghost"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mode change confirm */}
      <AnimatePresence>
        {confirmModeChange && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm p-4"
            onClick={() => setConfirmModeChange(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="workspace-dialog max-w-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-semibold text-fg mb-2">
                Switch to {confirmModeChange === "quick" ? "Quick" : "Deep"} mode?
              </h3>
              <p className="text-sm text-fg-muted mb-4">
                This regenerates the plan from the catalog. Your edits to the
                current plan will be lost.
              </p>
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setConfirmModeChange(null)}
                  className="workspace-btn-ghost"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmRegenerate}
                  className="workspace-btn-primary"
                >
                  Regenerate
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
