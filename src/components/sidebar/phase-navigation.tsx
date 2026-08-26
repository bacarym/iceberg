"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Icons } from "@/components/ui/icons";
import { useProjectStore } from "@/store/project-store";
import type { Phase, PhaseStatus } from "@/types";

interface PhaseNavigationProps {
  currentPhase: Phase;
  phases: Record<Phase, PhaseStatus>;
  onPhaseChange: (phase: Phase) => void;
  variant?: "sidebar" | "compact";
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
  variant = "sidebar",
}: PhaseNavigationProps) {
  const { getResearchReport } = useProjectStore();
  const hasResearchReport = !!getResearchReport();

  if (variant === "compact") {
    return (
      <CompactPhaseNavigation
        currentPhase={currentPhase}
        phases={phases}
        onPhaseChange={onPhaseChange}
        hasResearchReport={hasResearchReport}
      />
    );
  }

  return (
    <nav className="space-y-1">
      {phaseConfig.map((phase, index) => {
        const status = phases[phase.id];
        const isActive = currentPhase === phase.id;
        const isCompleted = status === "completed";
        const isLocked = isPhaseLocked(phase.id, status, hasResearchReport);
        const Icon = Icons[phase.id];

        return (
          <motion.button
            key={phase.id}
            onClick={() => !isLocked && onPhaseChange(phase.id)}
            disabled={isLocked}
            aria-label={
              isLocked && phase.id === "solution"
                ? "Solution (finish Validate first)"
                : phase.name
            }
            title={
              isLocked && phase.id === "solution"
                ? "Finish Validate first"
                : undefined
            }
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

function CompactPhaseNavigation({
  currentPhase,
  phases,
  onPhaseChange,
  hasResearchReport,
}: {
  currentPhase: Phase;
  phases: Record<Phase, PhaseStatus>;
  onPhaseChange: (phase: Phase) => void;
  hasResearchReport: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const activePhase = phaseConfig.find((phase) => phase.id === currentPhase)!;
  const ActiveIcon = Icons[activePhase.id];

  useEffect(() => {
    if (!isOpen) return;

    const closeOnOutsidePointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("mousedown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  return (
    <div ref={rootRef} className="workspace-phase-control">
      <button
        type="button"
        aria-label={`Current phase: ${activePhase.name}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((current) => !current)}
        className="workspace-phase-trigger"
      >
        <ActiveIcon aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{activePhase.name}</span>
        <Icons.chevronDown
          aria-hidden="true"
          className={cn(
            "h-3 w-3 transition-transform",
            isOpen && "rotate-180",
          )}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Project phases"
          className="workspace-phase-menu"
        >
          {phaseConfig.map((phase) => {
            const status = phases[phase.id];
            const isActive = phase.id === currentPhase;
            const isCompleted = status === "completed";
            const isLocked = isPhaseLocked(
              phase.id,
              status,
              hasResearchReport,
            );
            const Icon = Icons[phase.id];

            return (
              <button
                key={phase.id}
                type="button"
                role="menuitem"
                aria-label={
                  isLocked && phase.id === "solution"
                    ? "Solution (finish Validate first)"
                    : phase.name
                }
                title={
                  isLocked && phase.id === "solution"
                    ? "Finish Validate first"
                    : undefined
                }
                aria-current={isActive ? "page" : undefined}
                disabled={isLocked}
                onClick={() => {
                  if (isLocked) return;
                  onPhaseChange(phase.id);
                  setIsOpen(false);
                }}
                className={cn(
                  "workspace-phase-option",
                  isActive && "workspace-phase-option-active",
                  isLocked && "workspace-phase-option-locked",
                )}
              >
                {isCompleted ? (
                  <Icons.check aria-hidden="true" className="h-3.5 w-3.5" />
                ) : (
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                <span className="flex-1">{phase.name}</span>
                {isCompleted && (
                  <span className="workspace-phase-status">Done</span>
                )}
                {isLocked && phase.id === "solution" && (
                  <span className="workspace-phase-status">Validate first</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function isPhaseLocked(
  phase: Phase,
  status: PhaseStatus,
  hasResearchReport: boolean,
) {
  return status === "locked" || (phase === "solution" && !hasResearchReport);
}
