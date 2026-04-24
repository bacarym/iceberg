"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import { useProjectStore } from "@/store/project-store";
import type { Phase, PhaseStatus } from "@/types";

interface PhaseNavigationProps {
  currentPhase: Phase;
  phases: Record<Phase, PhaseStatus>;
  onPhaseChange: (phase: Phase) => void;
}

const phaseConfig: { id: Phase; name: string; description: string }[] = [
  {
    id: "ideation",
    name: "Discover",
    description: "Explore the problem",
  },
  {
    id: "research",
    name: "Validate",
    description: "Find evidence",
  },
  {
    id: "solution",
    name: "Solution",
    description: "Ideate solutions",
  },
];

export function PhaseNavigation({
  currentPhase,
  phases,
  onPhaseChange,
}: PhaseNavigationProps) {
  const { getResearchReport } = useProjectStore();
  const hasResearchReport = !!getResearchReport();

  return (
    <nav className="space-y-1">
      {phaseConfig.map((phase, index) => {
        const status = phases[phase.id];
        const isActive = currentPhase === phase.id;
        const isCompleted = status === "completed";
        // Solution phase is locked if no research has been done
        const isLocked = status === "locked" || (phase.id === "solution" && !hasResearchReport);
        const Icon = Icons[phase.id];

        return (
          <motion.button
            key={phase.id}
            onClick={() => !isLocked && onPhaseChange(phase.id)}
            disabled={isLocked}
            className={cn(
              "relative flex items-center gap-3 px-3 py-2.5 rounded-xl w-full",
              "transition-all duration-200 ease-out",
              isActive && "bg-primary-light",
              !isActive && !isLocked && "hover:bg-bg-secondary",
              isLocked && "opacity-40 cursor-not-allowed"
            )}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: index * 0.05 }}
          >
            {/* Icon */}
            <div
              className={cn(
                "w-9 h-9 rounded-xl flex items-center justify-center transition-colors",
                isActive && "bg-primary text-primary-foreground",
                isCompleted && !isActive && "bg-success-muted text-success",
                !isActive && !isCompleted && "bg-bg-secondary text-fg-muted"
              )}
            >
              {isCompleted && !isActive ? (
                <Icons.check className="w-4 h-4" />
              ) : (
                <Icon className="w-4 h-4" />
              )}
            </div>

            {/* Content */}
            <div className="flex-1 text-left">
              <div className="flex items-center gap-2">
                <span className={cn(
                  "font-medium text-sm transition-colors",
                  isActive && "text-primary",
                  isCompleted && !isActive && "text-success",
                  !isActive && !isCompleted && "text-fg"
                )}>
                  {phase.name}
                </span>
                {isCompleted && (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-success-muted text-success">
                    Done
                  </span>
                )}
              </div>
              <p className="text-xs text-fg-muted">{phase.description}</p>
            </div>

            {/* Active indicator */}
            {isActive && (
              <motion.div
                layoutId="activePhase"
                className="w-1 h-5 rounded-full bg-primary"
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
              />
            )}
          </motion.button>
        );
      })}
    </nav>
  );
}
