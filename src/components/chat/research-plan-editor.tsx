"use client";

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { AGENT_CATALOG } from "@/lib/research/catalog";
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
  "hn-algolia": "Hacker News",
  tavily: "Tavily Web",
};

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
    return AGENT_CATALOG.filter((def) => !planIds.has(def.id));
  }, [run.agents]);

  const editingAgent = run.agents.find((a) => a.id === editingAgentId);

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
      className="bg-surface border border-line rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="p-4 border-b border-line flex items-center justify-between bg-primary-muted/20">
        <div>
          <div className="text-xs font-medium text-primary uppercase tracking-wide">
            Research plan
          </div>
          <div className="font-semibold text-fg text-lg truncate max-w-[500px]">
            {run.topic}
          </div>
        </div>
        <div className="flex items-center gap-1 bg-bg-secondary rounded-xl p-1 text-xs">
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
      <div className="px-4 py-3 border-b border-line bg-bg-secondary/40 flex items-center justify-between text-sm">
        <div className="flex items-center gap-4 text-fg-secondary">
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
        {estimate.totalCostUsd > 2 && (
          <span className="text-xs text-warning font-medium">
            ⚠ Above $2 — consider reducing
          </span>
        )}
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
              className="p-3 rounded-xl border border-line hover:border-line-hover transition-colors group"
            >
              <div className="flex items-start gap-3">
                <div className="text-2xl w-9 h-9 flex items-center justify-center bg-bg-secondary rounded-lg shrink-0">
                  {agent.emoji}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <div className="font-medium text-fg text-sm">{agent.name}</div>
                    <span className="text-xs px-1.5 py-0.5 rounded bg-bg-secondary text-fg-muted">
                      {SOURCE_LABELS[agent.sourceId]}
                    </span>
                  </div>
                  <div className="text-xs text-fg-muted mt-0.5 truncate">
                    {agent.focus}
                  </div>
                  <div className="mt-2 text-xs font-mono text-fg-secondary bg-bg-secondary/60 px-2 py-1 rounded border border-line/50 truncate">
                    🔍 {agent.query}
                  </div>
                  {perAgent && (
                    <div className="mt-1.5 text-xs text-fg-muted">
                      {formatDuration(perAgent.durationSec)} · {formatCost(perAgent.costUsd)}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => setEditingAgentId(agent.id)}
                    className="p-1.5 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg text-xs"
                    title="Edit query"
                  >
                    ✏
                  </button>
                  <button
                    onClick={() => removeAgent(agent.id)}
                    className="p-1.5 rounded-lg hover:bg-error-muted text-fg-muted hover:text-error text-xs"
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
      <div className="p-3 border-t border-line flex items-center gap-2">
        <button
          onClick={() => setAddModalOpen(true)}
          disabled={availableToAdd.length === 0}
          className="flex-1 px-3 py-2 rounded-xl text-sm font-medium text-fg-secondary bg-bg-secondary hover:bg-primary-muted hover:text-primary disabled:opacity-40 transition-colors"
        >
          + Add agent from catalog {availableToAdd.length === 0 ? "(all added)" : `(${availableToAdd.length} available)`}
        </button>
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-line flex items-center justify-between gap-2 bg-bg-secondary/30">
        <button
          onClick={onCancel}
          className="px-4 py-2 rounded-xl text-sm font-medium text-fg-secondary hover:bg-bg-secondary"
        >
          Cancel
        </button>
        <button
          onClick={() => onStart(run)}
          disabled={run.agents.length === 0 || isStarting}
          className={cn(
            "px-5 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2",
            run.agents.length === 0 || isStarting
              ? "bg-bg-secondary text-fg-muted cursor-not-allowed"
              : "bg-fg text-bg hover:bg-fg/90",
          )}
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
              className="bg-surface border border-line rounded-2xl p-6 max-w-lg w-full shadow-xl max-h-[80vh] overflow-y-auto"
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
                    className="w-full text-left p-3 rounded-xl border border-line hover:border-primary hover:bg-primary-muted/20 transition-colors"
                  >
                    <div className="flex items-start gap-3">
                      <div className="text-xl w-8 h-8 flex items-center justify-center bg-bg-secondary rounded-lg">
                        {def.emoji}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-fg text-sm">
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
                className="mt-4 w-full px-4 py-2 rounded-xl text-sm text-fg-secondary hover:bg-bg-secondary"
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
              className="bg-surface border border-line rounded-2xl p-6 max-w-lg w-full shadow-xl"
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
                className="w-full px-3 py-2 border border-line rounded-lg bg-bg text-fg text-sm font-mono mb-3"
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
                className="w-full px-3 py-2 border border-line rounded-lg bg-bg text-fg-secondary text-sm mb-3"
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
                className="w-24 px-3 py-2 border border-line rounded-lg bg-bg text-fg text-sm mb-4"
              />
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setEditingAgentId(null)}
                  className="px-4 py-2 rounded-lg text-sm text-fg-secondary hover:bg-bg-secondary"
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
              className="bg-surface border border-line rounded-2xl p-6 max-w-sm shadow-xl"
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
                  className="px-4 py-2 rounded-lg text-sm text-fg-secondary hover:bg-bg-secondary"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmRegenerate}
                  className="px-4 py-2 rounded-lg text-sm bg-fg text-bg hover:bg-fg/90"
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
