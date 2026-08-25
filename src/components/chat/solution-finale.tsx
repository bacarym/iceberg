"use client";

import { motion } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

interface SolutionFinaleProps {
  hasBrief: boolean;
  hasBacklog: boolean;
  isGenerating: "brief" | "backlog" | null;
  onGenerateBrief: () => void;
  onGenerateBacklog: () => void;
  briefGeneratedAt?: string;
  backlogGeneratedAt?: string;
}

function relativeTime(iso?: string): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function SolutionFinale({
  hasBrief,
  hasBacklog,
  isGenerating,
  onGenerateBrief,
  onGenerateBacklog,
  briefGeneratedAt,
  backlogGeneratedAt,
}: SolutionFinaleProps) {
  if (hasBrief && hasBacklog) return null;

  const showBoth = !hasBrief && !hasBacklog;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="workspace-artifact p-4"
    >
      <div className="flex items-center gap-2 mb-1">
        <Icons.sparkles className="w-5 h-5 text-primary" />
        <span className="workspace-artifact-title">
          {showBoth ? "Your product spec is ready" : "One more step"}
        </span>
      </div>
      <p className="workspace-card-copy mb-4 text-fg-muted">
        {showBoth
          ? "Choose your next step to turn the spec into a concrete deliverable."
          : hasBrief
            ? `Brief generated ${relativeTime(briefGeneratedAt)}. Complete the flow:`
            : `Backlog generated ${relativeTime(backlogGeneratedAt)}. Complete the flow:`}
      </p>

      <div className={cn("grid gap-3", showBoth ? "md:grid-cols-2" : "")}>
        {!hasBrief && (
          <button
            onClick={onGenerateBrief}
            disabled={isGenerating !== null}
            className={cn(
              "workspace-inset-row group p-3 text-left hover:bg-primary-muted disabled:cursor-not-allowed disabled:opacity-60 transition-all",
              "flex flex-col gap-2",
            )}
          >
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-primary/10">
                <Icons.document className="w-4 h-4 text-primary" />
              </div>
              <span className="workspace-list-card-title">Export Build Brief</span>
              {isGenerating === "brief" && <Icons.loading className="w-4 h-4 animate-spin text-primary ml-auto" />}
            </div>
            <p className="workspace-card-copy text-fg-muted">
              A lean PRD you can hand to a dev or PM to start building.
            </p>
            <span className="text-xs text-fg-muted mt-1">~30 seconds</span>
          </button>
        )}

        {!hasBacklog && (
          <button
            onClick={onGenerateBacklog}
            disabled={isGenerating !== null}
            className={cn(
              "workspace-inset-row group p-3 text-left hover:bg-primary-muted disabled:cursor-not-allowed disabled:opacity-60 transition-all",
              "flex flex-col gap-2",
            )}
          >
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-primary/10">
                <Icons.zap className="w-4 h-4 text-primary" />
              </div>
              <span className="workspace-list-card-title">Enter Scoping Mode</span>
              {isGenerating === "backlog" && (
                <Icons.loading className="w-4 h-4 animate-spin text-primary ml-auto" />
              )}
            </div>
            <p className="workspace-card-copy text-fg-muted">
              Decompose MVP features into user stories with Given/When/Then acceptance.
            </p>
            <span className="text-xs text-fg-muted mt-1">~45 seconds</span>
          </button>
        )}
      </div>
    </motion.div>
  );
}
