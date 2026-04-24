"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import { PhaseNavigation } from "./phase-navigation";
import Link from "next/link";
import type { Phase, PhaseStatus } from "@/types";

interface SidebarProps {
  currentPhase: Phase;
  phases: Record<Phase, PhaseStatus>;
  onPhaseChange: (phase: Phase) => void;
  projectName: string;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function Sidebar({
  currentPhase,
  phases,
  onPhaseChange,
  projectName,
  isCollapsed = false,
  onToggleCollapse,
}: SidebarProps) {
  return (
    <motion.aside
      className={cn(
        "h-full flex flex-col bg-sidebar border-r border-line",
        "transition-all duration-300 ease-out",
        isCollapsed ? "w-16" : "w-64"
      )}
      initial={{ x: -20, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      {/* Header */}
      <div className="p-4 border-b border-line/50">
        <div className="flex items-center justify-between">
          {!isCollapsed && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <Link href="/dashboard" className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center">
                  <Icons.sparkles className="w-5 h-5 text-primary-foreground" />
                </div>
                <span className="font-semibold text-fg tracking-tight">Iceberg</span>
              </Link>
            </motion.div>
          )}
          
          {isCollapsed && (
            <Link href="/dashboard" className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center mx-auto">
              <Icons.sparkles className="w-5 h-5 text-primary-foreground" />
            </Link>
          )}

          {!isCollapsed && onToggleCollapse && (
            <button
              onClick={onToggleCollapse}
              className="p-1.5 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors"
            >
              <Icons.panelClose className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Project name */}
      {!isCollapsed && (
        <div className="px-4 py-3">
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-bg-secondary/50">
            <div className="w-8 h-8 rounded-lg bg-primary-muted flex items-center justify-center">
              <Icons.document className="w-4 h-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-fg truncate">
                {projectName || "New project"}
              </p>
              <p className="text-xs text-fg-muted">Active project</p>
            </div>
          </div>
        </div>
      )}

      {/* Phase navigation */}
      <div className="flex-1 overflow-y-auto px-3 py-2">
        {!isCollapsed ? (
          <>
            <p className="px-3 py-2 text-xs font-medium text-fg-muted uppercase tracking-wider">
              Phases
            </p>
            <PhaseNavigation
              currentPhase={currentPhase}
              phases={phases}
              onPhaseChange={onPhaseChange}
            />
          </>
        ) : (
          <div className="space-y-2 pt-2">
            {(["ideation", "research", "solution"] as Phase[]).map((phase) => {
              const Icon = Icons[phase];
              const isActive = currentPhase === phase;
              const isCompleted = phases[phase] === "completed";
              
              return (
                <button
                  key={phase}
                  onClick={() => phases[phase] !== "locked" && onPhaseChange(phase)}
                  disabled={phases[phase] === "locked"}
                  className={cn(
                    "w-10 h-10 rounded-xl flex items-center justify-center mx-auto",
                    "transition-all duration-200",
                    isActive && "bg-primary text-primary-foreground",
                    isCompleted && !isActive && "bg-success-muted text-success",
                    !isActive && !isCompleted && "hover:bg-bg-secondary text-fg-muted",
                    phases[phase] === "locked" && "opacity-40 cursor-not-allowed"
                  )}
                >
                  {isCompleted && !isActive ? (
                    <Icons.check className="w-4 h-4" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-line/50">
        {!isCollapsed ? (
          <div className="flex items-center justify-between">
            <Link 
              href="/dashboard" 
              className="flex items-center gap-2 px-3 py-2 rounded-xl text-fg-muted text-sm hover:bg-bg-secondary hover:text-fg transition-all"
            >
              <Icons.arrowRight className="w-4 h-4 rotate-180" />
              <span>Dashboard</span>
            </Link>
            <button className="p-2 rounded-lg hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors">
              <Icons.settings className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            <Link 
              href="/dashboard" 
              className="w-10 h-10 rounded-xl flex items-center justify-center mx-auto hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors"
            >
              <Icons.arrowRight className="w-4 h-4 rotate-180" />
            </Link>
            <button className="w-10 h-10 rounded-xl flex items-center justify-center mx-auto hover:bg-bg-secondary text-fg-muted hover:text-fg transition-colors">
              <Icons.settings className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </motion.aside>
  );
}
