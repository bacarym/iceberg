"use client";

import { useEffect, useRef, useState } from "react";
import { Icons } from "@/components/ui/icons";
import {
  APP_MODELS,
  getAppModel,
  type AppModelId,
} from "@/lib/llm/models";
import { cn } from "@/lib/utils";

interface ProjectModelMenuProps {
  modelId: AppModelId;
  onModelChange: (modelId: AppModelId) => void;
  disabled?: boolean;
  compact?: boolean;
}

export function ProjectModelMenu({
  modelId,
  onModelChange,
  disabled = false,
  compact = false,
}: ProjectModelMenuProps) {
  return (
    <ProjectModelMenuContent
      key={disabled ? "disabled" : "enabled"}
      modelId={modelId}
      onModelChange={onModelChange}
      disabled={disabled}
      compact={compact}
    />
  );
}

function ProjectModelMenuContent({
  modelId,
  onModelChange,
  disabled = false,
  compact = false,
}: ProjectModelMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const currentModel = getAppModel(modelId);
  const currentIndex = APP_MODELS.findIndex((model) => model.id === modelId);

  const openMenu = () => {
    if (disabled) return;
    setActiveIndex(currentIndex);
    setIsOpen(true);
  };

  const closeAndRestoreFocus = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const selectModel = (nextModelId: AppModelId) => {
    if (disabled) return;
    onModelChange(nextModelId);
    closeAndRestoreFocus();
  };

  const moveActiveOption = (step: number) => {
    setActiveIndex(
      (current) => (current + step + APP_MODELS.length) % APP_MODELS.length,
    );
  };

  useEffect(() => {
    if (isOpen) {
      optionRefs.current[activeIndex]?.focus();
    }
  }, [activeIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideInteraction = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideInteraction);
    document.addEventListener("click", handleOutsideInteraction);
    return () => {
      document.removeEventListener("mousedown", handleOutsideInteraction);
      document.removeEventListener("click", handleOutsideInteraction);
    };
  }, [isOpen]);

  return (
    <div
      ref={rootRef}
      className="relative shrink-0"
      onBlurCapture={(event) => {
        const nextTarget = event.relatedTarget as Node | null;
        if (
          isOpen &&
          (!nextTarget || !event.currentTarget.contains(nextTarget))
        ) {
          setIsOpen(false);
        }
      }}
      onKeyUpCapture={(event) => {
        if (
          isOpen &&
          event.key === "Tab" &&
          document.activeElement === triggerRef.current
        ) {
          setIsOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Model · ${currentModel.label}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        disabled={disabled}
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" ||
            event.key === " " ||
            event.key === "Space" ||
            event.key === "Spacebar" ||
            event.key === "ArrowDown" ||
            event.key === "ArrowUp"
          ) {
            event.preventDefault();
            openMenu();
          }
        }}
        className={cn(
          "inline-flex max-w-full items-center gap-1.5",
          compact
            ? "workspace-model-trigger"
            : "min-h-10 rounded-[8px] px-2.5",
          "text-xs font-medium text-fg-secondary transition-colors",
          "hover:bg-bg-secondary hover:text-fg",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        {compact ? (
          <>
            <Icons.settings aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Model</span>
          </>
        ) : (
          <>
            <span className="truncate">Model · {currentModel.label}</span>
            <Icons.chevronDown
              aria-hidden="true"
              className={cn(
                "h-3.5 w-3.5 shrink-0 transition-transform",
                isOpen && "rotate-180",
              )}
            />
          </>
        )}
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Choose project model"
          className={cn(
            "absolute bottom-full z-30 mb-2",
            compact ? "right-0 workspace-model-menu-compact" : "left-0",
            "workspace-model-menu",
          )}
        >
          {APP_MODELS.map((model, index) => {
            const selected = model.id === modelId;
            return (
              <button
                key={model.id}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                type="button"
                role="option"
                aria-label={model.label}
                aria-selected={selected}
                tabIndex={index === activeIndex ? 0 : -1}
                onClick={() => selectModel(model.id)}
                onMouseEnter={() => setActiveIndex(index)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    moveActiveOption(1);
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    moveActiveOption(-1);
                  } else if (event.key === "Home") {
                    event.preventDefault();
                    setActiveIndex(0);
                  } else if (event.key === "End") {
                    event.preventDefault();
                    setActiveIndex(APP_MODELS.length - 1);
                  } else if (
                    event.key === "Enter" ||
                    event.key === " " ||
                    event.key === "Space" ||
                    event.key === "Spacebar"
                  ) {
                    event.preventDefault();
                    selectModel(model.id);
                  } else if (event.key === "Escape") {
                    event.preventDefault();
                    closeAndRestoreFocus();
                  }
                }}
                className={cn(
                  "flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30",
                  selected
                    ? "bg-primary-muted/30 text-fg"
                    : "text-fg-secondary hover:bg-bg-secondary hover:text-fg",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium">
                      {model.label}
                    </span>
                    {model.recommended && (
                      <span className="rounded-full bg-success-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-success">
                        Recommended
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-xs text-fg-muted">
                    {model.description}
                  </span>
                </span>
                {selected && (
                  <Icons.check
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-primary"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
