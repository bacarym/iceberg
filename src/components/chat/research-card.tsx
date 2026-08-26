"use client";

import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import { formatDuration } from "@/lib/utils";
import type { ResearchTask, ResearchAgent } from "@/types";

interface ResearchCardProps {
  task: ResearchTask;
}

const FLAG_EMOJIS: Record<string, string> = {
  us: "🇺🇸",
  uk: "🇬🇧",
  fr: "🇫🇷",
  de: "🇩🇪",
  es: "🇪🇸",
  pt: "🇵🇹",
  cn: "🇨🇳",
  jp: "🇯🇵",
  kr: "🇰🇷",
  br: "🇧🇷",
  in: "🇮🇳",
  au: "🇦🇺",
};

export function ResearchCard({ task }: ResearchCardProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  const isCompleted = task.status === "completed";
  const isRunning = task.status === "running";
  const hasError = task.status === "error";

  const startedAt = task.startedAt ? new Date(task.startedAt).getTime() : NaN;
  const completedAt = task.completedAt ? new Date(task.completedAt).getTime() : NaN;
  const duration =
    Number.isFinite(startedAt) && Number.isFinite(completedAt)
      ? Math.round((completedAt - startedAt) / 1000)
      : null;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="workspace-artifact overflow-hidden"
    >
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="workspace-list-card w-full border-0 bg-transparent"
      >
        <div
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px]",
            isCompleted && "bg-success-muted text-success",
            isRunning && "bg-warning-muted text-warning",
            hasError && "bg-error-muted text-error",
            task.status === "pending" && "bg-bg-tertiary text-fg-muted"
          )}
        >
          {isCompleted && <Icons.check className="h-3.5 w-3.5" />}
          {isRunning && <Icons.loading className="h-3.5 w-3.5 animate-spin" />}
          {hasError && <Icons.error className="h-3.5 w-3.5" />}
          {task.status === "pending" && <Icons.clock className="h-3.5 w-3.5" />}
        </div>

        <div className="min-w-0 flex-1 text-left">
          <div className="workspace-list-card-title">
            {isCompleted ? "Completed research" : isRunning ? "Research running" : "Research"}
          </div>
          <div className="workspace-list-card-meta mt-0.5">
            {task.totalSources} sources
            {duration ? ` · ${formatDuration(duration)}` : ""}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {task.agents.slice(0, 3).flatMap((agent) =>
            agent.flags.slice(0, 2)
          ).slice(0, 4).map((flag, i) => (
            <span key={i} className="text-xs">{FLAG_EMOJIS[flag] || "🌐"}</span>
          ))}
          <motion.div
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={{ duration: 0.2 }}
          >
            <Icons.chevronDown className="h-4 w-4 text-fg-muted" />
          </motion.div>
        </div>
      </button>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="space-y-2 border-t border-[var(--workspace-soft-line)] p-3">
              {task.agents.map((agent, index) => (
                <AgentRow key={agent.id} agent={agent} index={index} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isCompleted && task.findings && (
        <div className="border-t border-[var(--workspace-soft-line)] p-3 pt-2">
          <div className="workspace-list-card">
            <Icons.document className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" />
            <div className="min-w-0 flex-1">
              <div className="workspace-list-card-title">{task.question}</div>
              <div className="workspace-list-card-meta mt-0.5">Research report</div>
            </div>
            <Icons.chevronRight className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" />
          </div>
        </div>
      )}
    </motion.div>
  );
}

function AgentRow({ agent, index }: { agent: ResearchAgent; index: number }) {
  const isCompleted = agent.status === "completed";
  const isRunning = agent.status === "running";

  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.05 }}
      className="workspace-list-card"
    >
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-[var(--workspace-inset)]">
        {isRunning ? (
          <Icons.loading className="h-3.5 w-3.5 animate-spin text-warning" />
        ) : (
          <Icons.search className="h-3.5 w-3.5 text-fg-muted" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="workspace-list-card-title">{agent.name}</div>
        <div className="workspace-list-card-meta mt-0.5">
          {isCompleted ? "Completed" : isRunning ? "Running" : agent.status}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {agent.flags.map((flag, i) => (
          <span key={i} className="text-xs">
            {FLAG_EMOJIS[flag] || "🌐"}
          </span>
        ))}
      </div>
    </motion.div>
  );
}
