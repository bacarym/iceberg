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

  const duration = task.completedAt && task.startedAt
    ? Math.round((task.completedAt.getTime() - task.startedAt.getTime()) / 1000)
    : null;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="p-4 rounded-xl bg-bg-secondary border border-line overflow-hidden"
    >
      {/* Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3">
          {/* Status icon */}
          <div
            className={cn(
              "w-5 h-5 rounded-full flex items-center justify-center",
              isCompleted && "bg-success-muted text-success",
              isRunning && "bg-warning-muted text-warning",
              hasError && "bg-error-muted text-error",
              task.status === "pending" && "bg-bg-tertiary text-fg-muted"
            )}
          >
            {isCompleted && <Icons.check className="w-3 h-3" />}
            {isRunning && <Icons.loading className="w-3 h-3 animate-spin" />}
            {hasError && <Icons.error className="w-3 h-3" />}
            {task.status === "pending" && <Icons.clock className="w-3 h-3" />}
          </div>

          <span className="font-medium text-sm text-fg">
            {isCompleted ? "Recherche terminée" : isRunning ? "Recherche en cours" : "Recherche"}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {/* Source flags preview */}
          <div className="flex items-center gap-0.5">
            {task.agents.slice(0, 3).flatMap((agent) => 
              agent.flags.slice(0, 2)
            ).slice(0, 4).map((flag, i) => (
              <span key={i} className="text-xs">{FLAG_EMOJIS[flag] || "🌐"}</span>
            ))}
          </div>

          {/* Meta info */}
          <div className="flex items-center gap-2 text-xs text-fg-muted">
            <span>{task.totalSources} sources</span>
            {duration && (
              <>
                <span className="text-line">•</span>
                <span>{formatDuration(duration)}</span>
              </>
            )}
          </div>

          {/* Expand icon */}
          <motion.div
            animate={{ rotate: isExpanded ? 180 : 0 }}
            transition={{ duration: 0.2 }}
          >
            <Icons.chevronDown className="w-4 h-4 text-fg-muted" />
          </motion.div>
        </div>
      </button>

      {/* Expanded content */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="pt-4 mt-4 border-t border-line space-y-2">
              {task.agents.map((agent, index) => (
                <AgentRow key={agent.id} agent={agent} index={index} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Document reference */}
      {isCompleted && task.findings && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="mt-4 pt-4 border-t border-line"
        >
          <div className="flex items-center gap-2 p-3 rounded-lg bg-bg hover:bg-bg-tertiary transition-colors cursor-pointer group">
            <Icons.document className="w-4 h-4 text-fg-muted" />
            <span className="text-sm font-medium text-fg flex-1">
              {task.question}
            </span>
            <span className="text-xs text-fg-muted group-hover:text-fg transition-colors">
              Document
            </span>
            <Icons.chevronRight className="w-4 h-4 text-fg-muted group-hover:text-fg transition-colors" />
          </div>
        </motion.div>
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
      className="flex items-center gap-3 py-2 px-3 rounded-lg hover:bg-bg transition-colors"
    >
      {/* Connector line */}
      <div className="flex flex-col items-center">
        <div
          className={cn(
            "w-1.5 h-1.5 rounded-full",
            isCompleted && "bg-success",
            isRunning && "bg-warning animate-pulse",
            agent.status === "pending" && "bg-fg-muted",
            agent.status === "error" && "bg-error"
          )}
        />
      </div>

      {/* Agent icon */}
      <div className="w-6 h-6 rounded-lg bg-bg-tertiary flex items-center justify-center">
        {isRunning ? (
          <Icons.loading className="w-3 h-3 text-warning animate-spin" />
        ) : (
          <Icons.search className="w-3 h-3 text-fg-muted" />
        )}
      </div>

      {/* Agent name */}
      <div className="flex-1 min-w-0">
        <span className="text-sm text-fg truncate block">
          {agent.name}
        </span>
      </div>

      {/* Status */}
      <div className="flex items-center gap-2">
        {isCompleted && (
          <span className="text-xs text-success font-medium">Terminé</span>
        )}
        {isRunning && (
          <span className="text-xs text-warning font-medium">En cours...</span>
        )}

        {/* Flags */}
        <div className="flex items-center gap-0.5">
          {agent.flags.map((flag, i) => (
            <span key={i} className="text-xs">
              {FLAG_EMOJIS[flag] || "🌐"}
            </span>
          ))}
        </div>
      </div>
    </motion.div>
  );
}
