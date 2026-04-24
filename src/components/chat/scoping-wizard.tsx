"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { exportBacklogAsMarkdown } from "@/lib/export";
import type { AcceptanceCriterion, Backlog, BacklogStory, ProductSpec } from "@/types";

type RefineAction = "regenerate-ac" | "split";

interface ScopingWizardProps {
  backlog: Backlog;
  projectName: string;
  projectId: string;
  onUpdateStory: (storyId: string, patch: Partial<BacklogStory>) => void;
  onSplitStory: (storyId: string, newStories: BacklogStory[]) => void;
  onDeleteStory: (storyId: string) => void;
  onRegenerateBacklog: () => void;
  productSpecForRefine: ProductSpec | undefined;
  isRegenerating?: boolean;
}

const PRIORITIES: Array<BacklogStory["priority"]> = ["P0", "P1", "P2"];
const ESTIMATES: Array<NonNullable<BacklogStory["estimate"]>> = ["XS", "S", "M", "L", "XL"];

function acId(): string {
  return `ac_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function ScopingWizard({
  backlog,
  projectName,
  projectId,
  onUpdateStory,
  onSplitStory,
  onDeleteStory,
  onRegenerateBacklog,
  productSpecForRefine,
  isRegenerating,
}: ScopingWizardProps) {
  const [mode, setMode] = useState<"wizard" | "table">("wizard");
  const [index, setIndex] = useState(0);
  const [refineBusy, setRefineBusy] = useState<RefineAction | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [regenConfirm, setRegenConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const safeIndex = Math.min(index, Math.max(0, backlog.stories.length - 1));
  const current = backlog.stories[safeIndex];

  const callRefine = async (action: RefineAction) => {
    if (!current) return;
    setRefineBusy(action);
    setRefineError(null);
    try {
      const res = await fetch("/api/solution/scoping/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          projectId,
          story: current,
          context: {
            productSpec: productSpecForRefine,
            otherStoryTitles: backlog.stories.filter((s) => s.id !== current.id).map((s) => s.title),
          },
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Refine failed");
      }
      const data = (await res.json()) as { stories: BacklogStory[] };
      if (action === "regenerate-ac") {
        onUpdateStory(current.id, { acceptanceCriteria: data.stories[0].acceptanceCriteria });
      } else if (action === "split") {
        onSplitStory(current.id, data.stories);
        setIndex(safeIndex);
      }
    } catch (err) {
      setRefineError((err as Error).message);
    } finally {
      setRefineBusy(null);
    }
  };

  const confirmDelete = () => {
    if (!current) return;
    setDeleteConfirm(false);
    onDeleteStory(current.id);
    setIndex(Math.max(0, safeIndex - 1));
  };

  const handleAddAC = () => {
    if (!current) return;
    const newAC: AcceptanceCriterion = { id: acId(), given: "", when: "", then: "" };
    onUpdateStory(current.id, {
      acceptanceCriteria: [...current.acceptanceCriteria, newAC],
    });
  };

  const handleRemoveAC = (acIdToRemove: string) => {
    if (!current) return;
    onUpdateStory(current.id, {
      acceptanceCriteria: current.acceptanceCriteria.filter((ac) => ac.id !== acIdToRemove),
    });
  };

  const handleUpdateAC = (
    acIdToEdit: string,
    field: keyof AcceptanceCriterion,
    value: string,
  ) => {
    if (!current) return;
    onUpdateStory(current.id, {
      acceptanceCriteria: current.acceptanceCriteria.map((ac) =>
        ac.id === acIdToEdit ? { ...ac, [field]: value } : ac,
      ),
    });
  };

  if (backlog.stories.length === 0) {
    return (
      <div className="bg-surface border border-line rounded-2xl p-6 text-center">
        <p className="text-fg-muted">No stories in the backlog. Click Regenerate to try again.</p>
        <button
          onClick={() => setRegenConfirm(true)}
          className="mt-3 px-4 py-2 rounded-lg bg-fg text-bg text-sm font-medium"
        >
          Regenerate
        </button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface border border-line rounded-2xl overflow-hidden shadow-sm"
    >
      <div className="p-4 bg-primary-muted/30 border-b border-line flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icons.zap className="w-5 h-5 text-primary" />
          <div>
            <div className="font-semibold text-fg">Scoping — {backlog.stories.length} stories</div>
            <div className="text-xs text-fg-muted">
              Generated {new Date(backlog.generatedAt).toLocaleString()}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-bg-secondary rounded-lg p-0.5 text-xs">
            <button
              onClick={() => setMode("wizard")}
              className={cn(
                "px-2 py-1 rounded",
                mode === "wizard" ? "bg-surface shadow-sm text-fg" : "text-fg-muted",
              )}
            >
              Wizard
            </button>
            <button
              onClick={() => setMode("table")}
              className={cn(
                "px-2 py-1 rounded",
                mode === "table" ? "bg-surface shadow-sm text-fg" : "text-fg-muted",
              )}
            >
              Table
            </button>
          </div>
          <button
            onClick={() => exportBacklogAsMarkdown(backlog, projectName)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-bg-secondary hover:bg-primary-muted text-fg-secondary transition-colors"
          >
            ⬇ Export .md
          </button>
          <button
            onClick={() => setRegenConfirm(true)}
            disabled={isRegenerating}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-fg-secondary hover:bg-bg-secondary disabled:opacity-60 flex items-center gap-1"
          >
            {isRegenerating ? (
              <Icons.loading className="w-3 h-3 animate-spin" />
            ) : (
              <Icons.refresh className="w-3 h-3" />
            )}
            Regenerate
          </button>
        </div>
      </div>

      {refineError && (
        <div className="px-4 py-2 bg-error-muted border-b border-error/30 text-error text-sm">
          {refineError}
        </div>
      )}

      <div className="p-5">
        {mode === "wizard" && current && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-fg-muted">
                Story {safeIndex + 1} of {backlog.stories.length}
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={current.priority}
                  onChange={(e) =>
                    onUpdateStory(current.id, { priority: e.target.value as BacklogStory["priority"] })
                  }
                  className="text-xs border border-line rounded-lg px-2 py-1 bg-bg"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <select
                  value={current.estimate ?? ""}
                  onChange={(e) =>
                    onUpdateStory(current.id, {
                      estimate: (e.target.value || undefined) as BacklogStory["estimate"],
                    })
                  }
                  className="text-xs border border-line rounded-lg px-2 py-1 bg-bg"
                >
                  <option value="">—</option>
                  {ESTIMATES.map((e) => (
                    <option key={e} value={e}>
                      {e}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="block text-xs font-medium text-fg-muted mb-1">Title</label>
            <textarea
              value={current.title}
              onChange={(e) => onUpdateStory(current.id, { title: e.target.value })}
              rows={2}
              className="w-full px-3 py-2 border border-line rounded-lg bg-bg text-fg text-sm font-medium mb-3"
            />

            <label className="block text-xs font-medium text-fg-muted mb-1">
              Description (optional)
            </label>
            <textarea
              value={current.description ?? ""}
              onChange={(e) =>
                onUpdateStory(current.id, { description: e.target.value || undefined })
              }
              rows={2}
              className="w-full px-3 py-2 border border-line rounded-lg bg-bg text-fg-secondary text-sm mb-4"
              placeholder="Additional context for this story"
            />

            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-fg">
                Acceptance Criteria ({current.acceptanceCriteria.length})
              </h4>
              <button onClick={handleAddAC} className="text-xs text-primary hover:underline">
                + Add AC
              </button>
            </div>

            <div className="space-y-2 mb-4">
              {current.acceptanceCriteria.map((ac) => (
                <div
                  key={ac.id}
                  className="grid grid-cols-[auto_1fr_auto] gap-2 items-start bg-bg-secondary/50 border border-line rounded-lg p-2"
                >
                  <div className="text-xs font-medium text-fg-muted w-14 pt-1.5">Given</div>
                  <input
                    value={ac.given}
                    onChange={(e) => handleUpdateAC(ac.id, "given", e.target.value)}
                    className="px-2 py-1 text-sm bg-bg border border-line rounded col-span-2"
                  />
                  <div className="text-xs font-medium text-fg-muted w-14 pt-1.5">When</div>
                  <input
                    value={ac.when}
                    onChange={(e) => handleUpdateAC(ac.id, "when", e.target.value)}
                    className="px-2 py-1 text-sm bg-bg border border-line rounded col-span-2"
                  />
                  <div className="text-xs font-medium text-fg-muted w-14 pt-1.5">Then</div>
                  <input
                    value={ac.then}
                    onChange={(e) => handleUpdateAC(ac.id, "then", e.target.value)}
                    className="px-2 py-1 text-sm bg-bg border border-line rounded"
                  />
                  <button
                    onClick={() => handleRemoveAC(ac.id)}
                    className="text-xs text-fg-muted hover:text-error p-1 self-start"
                    title="Remove AC"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-line">
              <button
                onClick={() => setIndex(Math.max(0, safeIndex - 1))}
                disabled={safeIndex === 0}
                className="px-3 py-1.5 rounded-lg text-sm font-medium text-fg-secondary hover:bg-bg-secondary disabled:opacity-40"
              >
                ◀ Previous
              </button>
              <div className="flex-1 flex items-center gap-2">
                <button
                  onClick={() => callRefine("regenerate-ac")}
                  disabled={refineBusy !== null}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-primary-muted text-primary hover:bg-primary-muted/80 disabled:opacity-60 flex items-center gap-1"
                >
                  {refineBusy === "regenerate-ac" ? (
                    <Icons.loading className="w-3 h-3 animate-spin" />
                  ) : (
                    "🔄"
                  )}{" "}
                  Regen AC
                </button>
                <button
                  onClick={() => callRefine("split")}
                  disabled={refineBusy !== null}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-bg-secondary text-fg-secondary hover:bg-primary-muted disabled:opacity-60 flex items-center gap-1"
                >
                  {refineBusy === "split" ? <Icons.loading className="w-3 h-3 animate-spin" /> : "✂"}{" "}
                  Split
                </button>
                <button
                  onClick={() => setDeleteConfirm(true)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-error hover:bg-error-muted"
                >
                  🗑 Delete
                </button>
              </div>
              <button
                onClick={() => setIndex(Math.min(backlog.stories.length - 1, safeIndex + 1))}
                disabled={safeIndex >= backlog.stories.length - 1}
                className="px-3 py-1.5 rounded-lg text-sm font-medium text-fg-secondary hover:bg-bg-secondary disabled:opacity-40"
              >
                Next ▶
              </button>
            </div>
          </div>
        )}

        {mode === "table" && (
          <TableMode
            backlog={backlog}
            onUpdateStory={onUpdateStory}
            onDeleteStory={onDeleteStory}
            onJumpToWizard={(storyIdx) => {
              setIndex(storyIdx);
              setMode("wizard");
            }}
          />
        )}
      </div>

      <AnimatePresence>
        {regenConfirm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm"
            onClick={() => setRegenConfirm(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface border border-line rounded-2xl p-6 max-w-sm shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-semibold text-fg mb-2">Regenerate backlog?</h3>
              <p className="text-sm text-fg-muted mb-4">
                This replaces the entire backlog with a fresh generation. Story edits cannot be
                recovered.
              </p>
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setRegenConfirm(false)}
                  className="px-4 py-2 rounded-lg text-sm text-fg-secondary hover:bg-bg-secondary"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setRegenConfirm(false);
                    onRegenerateBacklog();
                  }}
                  className="px-4 py-2 rounded-lg text-sm bg-fg text-bg hover:bg-fg/90"
                >
                  Regenerate
                </button>
              </div>
            </motion.div>
          </div>
        )}
        {deleteConfirm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm"
            onClick={() => setDeleteConfirm(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface border border-line rounded-2xl p-6 max-w-sm shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-semibold text-fg mb-2">Delete this story?</h3>
              <p className="text-sm text-fg-muted mb-4">
                This cannot be undone. Other stories are unaffected.
              </p>
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setDeleteConfirm(false)}
                  className="px-4 py-2 rounded-lg text-sm text-fg-secondary hover:bg-bg-secondary"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  className="px-4 py-2 rounded-lg text-sm bg-error text-bg hover:bg-error/90"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function TableMode({
  backlog,
  onUpdateStory,
  onDeleteStory,
  onJumpToWizard,
}: {
  backlog: Backlog;
  onUpdateStory: (id: string, patch: Partial<BacklogStory>) => void;
  onDeleteStory: (id: string) => void;
  onJumpToWizard: (idx: number) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-fg-muted border-b border-line">
            <th className="text-left py-2 pr-3">#</th>
            <th className="text-left py-2 pr-3 w-20">Priority</th>
            <th className="text-left py-2 pr-3">Title</th>
            <th className="text-left py-2 pr-3 w-12">AC</th>
            <th className="text-left py-2 pr-3 w-12">Est</th>
            <th className="py-2"></th>
          </tr>
        </thead>
        <tbody>
          {backlog.stories.map((s, i) => (
            <tr key={s.id} className="border-b border-line/50 hover:bg-bg-secondary/50">
              <td className="py-2 pr-3 text-fg-muted font-mono">{i + 1}</td>
              <td className="py-2 pr-3">
                <select
                  value={s.priority}
                  onChange={(e) =>
                    onUpdateStory(s.id, { priority: e.target.value as BacklogStory["priority"] })
                  }
                  className="text-xs border border-line rounded px-1 py-0.5 bg-bg"
                >
                  <option value="P0">P0</option>
                  <option value="P1">P1</option>
                  <option value="P2">P2</option>
                </select>
              </td>
              <td className="py-2 pr-3">
                <button
                  onClick={() => onJumpToWizard(i)}
                  className="text-left text-fg hover:text-primary underline-offset-2 hover:underline"
                >
                  {s.title}
                </button>
              </td>
              <td className="py-2 pr-3 text-fg-muted text-xs">{s.acceptanceCriteria.length}</td>
              <td className="py-2 pr-3 text-fg-muted text-xs">{s.estimate ?? "—"}</td>
              <td className="py-2">
                <button
                  onClick={() => onDeleteStory(s.id)}
                  className="text-fg-muted hover:text-error text-xs"
                >
                  🗑
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
