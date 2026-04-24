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
    <div className="flex items-center gap-1 px-3 py-2 bg-zinc-50 dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800">
      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mr-2">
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
                "w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold transition-all",
                isCompleted && "bg-emerald-500 text-white",
                isCurrent && "bg-primary text-white ring-2 ring-primary/30",
                isPending && "bg-zinc-200 dark:bg-zinc-700 text-zinc-400 dark:text-zinc-500"
              )}
              title={`Level ${level.id}: ${level.name}`}
            >
              {isCompleted ? "✓" : level.short}
            </div>
            {index < levels.length - 1 && (
              <div
                className={cn(
                  "w-4 h-0.5 mx-0.5",
                  isCompleted ? "bg-emerald-500" : "bg-zinc-200 dark:bg-zinc-700"
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
