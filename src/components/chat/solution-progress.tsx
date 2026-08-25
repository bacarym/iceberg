"use client";

import { cn } from "@/lib/utils";

interface SolutionProgressProps {
  currentLevel: number;
  completedLevels: number[];
}

const levels = [
  { id: 1, name: "Strategy", short: "1" },
  { id: 2, name: "Timing", short: "2" },
  { id: 3, name: "Mechanics", short: "3" },
  { id: 4, name: "Results", short: "4" },
  { id: 5, name: "Measurement", short: "5" },
];

export function SolutionProgress({ currentLevel, completedLevels }: SolutionProgressProps) {
  return (
    <div className="workspace-solution-progress">
      <span className="workspace-solution-progress-label">
        Level
      </span>
      {levels.map((level, index) => {
        const isCompleted = completedLevels.includes(level.id);
        const isCurrent = level.id === currentLevel;
        const isPending = !isCompleted && !isCurrent;

        return (
          <div key={level.id} className="flex items-center">
            <div
              className={cn(
                "workspace-solution-step",
                isCompleted && "workspace-solution-step-completed",
                isCurrent && "workspace-solution-step-current",
                isPending && "workspace-solution-step-pending",
              )}
              title={`Level ${level.id}: ${level.name}`}
            >
              {isCompleted ? "✓" : level.short}
            </div>
            {index < levels.length - 1 && (
              <div
                className={cn(
                  "workspace-solution-connector",
                  isCompleted
                    ? "workspace-solution-connector-completed"
                    : "workspace-solution-connector-pending",
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
