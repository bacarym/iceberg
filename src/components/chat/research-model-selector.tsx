"use client";

import { cn } from "@/lib/utils";
import {
  APP_MODELS,
  getAppModel,
  resolveAppModelId,
  type AppModelId,
} from "@/lib/llm/models";

interface ProjectModelSelectorProps {
  value: AppModelId;
  onChange: (modelId: AppModelId) => void;
  disabled?: boolean;
}

export function ProjectModelSelector({
  value,
  onChange,
  disabled = false,
}: ProjectModelSelectorProps) {
  return (
    <fieldset className="w-full">
      <legend className="text-sm font-semibold text-fg">
        Choose the project model
      </legend>
      <p className="text-xs text-fg-muted mt-1 mb-3">
        This model powers every AI step in this exploration.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {APP_MODELS.map((model) => {
          const selected = model.id === value;
          const descriptionId = `project-model-${model.id}-description`;
          return (
            <label
              key={model.id}
              className={cn(
                "relative min-h-28 rounded-xl border p-3 cursor-pointer transition-colors",
                "focus-within:ring-2 focus-within:ring-primary/40",
                selected
                  ? "border-primary bg-primary-muted/25"
                  : "border-line bg-bg hover:border-line-hover",
                disabled && "cursor-not-allowed opacity-60",
              )}
            >
              <input
                type="radio"
                name="project-model"
                value={model.id}
                checked={selected}
                disabled={disabled}
                aria-label={model.label}
                aria-describedby={descriptionId}
                onChange={() => onChange(model.id)}
                className="sr-only"
              />
              <span className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                    selected
                      ? "border-primary bg-primary"
                      : "border-line-hover bg-surface",
                  )}
                >
                  {selected && (
                    <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-fg">
                      {model.label}
                    </span>
                    {model.recommended && (
                      <span className="rounded-full bg-success-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-success">
                        Recommended
                      </span>
                    )}
                  </span>
                  <span
                    id={descriptionId}
                    className="mt-1 block text-xs leading-relaxed text-fg-muted"
                  >
                    {model.description}
                  </span>
                  {model.warning && (
                    <span className="mt-2 block text-xs font-medium text-warning">
                      {model.warning}
                    </span>
                  )}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export { ProjectModelSelector as ResearchModelSelector };

export function ResearchModelBadge({
  modelId,
  className,
}: {
  modelId?: AppModelId;
  className?: string;
}) {
  const model = getAppModel(resolveAppModelId(modelId));
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-line bg-bg-secondary px-2.5 py-1 text-xs text-fg-secondary",
        className,
      )}
      title="Analysis model"
    >
      <span className="text-fg-muted">Model</span>
      <span aria-hidden="true">·</span>
      <span className="font-medium text-fg">{model.label}</span>
    </span>
  );
}
