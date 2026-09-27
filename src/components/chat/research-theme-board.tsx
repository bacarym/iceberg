"use client";

import { useState } from "react";
import { Icons } from "@/components/ui/icons";
import { SourceIcon, sourceResultNoun } from "@/components/ui/source-icon";
import { cn } from "@/lib/utils";
import { limitSourceItems } from "@/lib/research/source-availability";
import {
  RESEARCH_MAX_SOURCES,
  clampMaxSources,
  themeStatusFromSources,
} from "@/lib/research/theme-agents";

export { RESEARCH_MAX_SOURCES, clampMaxSources, themeStatusFromSources };

export type ThemeSourceStatus = "ready" | "running" | "completed" | "error";

export type ThemeSourceMark = {
  id: string;
  sourceId?: string;
  label: string;
  maxItems: number;
  status?: ThemeSourceStatus;
  found?: number;
};

export type ThemeAgentCard = {
  id: string;
  title: string;
  status: ThemeSourceStatus;
  sources: ThemeSourceMark[];
};

export type ResearchBoardPhase = "plan" | "running" | "completed";

export type SourceProgressEvent = {
  themeId: string;
  sourceId: string;
  status: ThemeSourceStatus;
  found?: number;
};

export function applySourceProgress(
  themes: ThemeAgentCard[],
  event: SourceProgressEvent,
): ThemeAgentCard[] {
  return themes.map((theme) => {
    if (theme.id !== event.themeId) {
      return { ...theme, status: themeStatusFromSources(theme.sources) };
    }
    const sources = theme.sources.map((source) =>
      source.id === event.sourceId
        ? {
            ...source,
            status: event.status,
            found: event.found ?? source.found,
          }
        : source,
    );
    return {
      ...theme,
      sources,
      status: themeStatusFromSources(sources),
    };
  });
}

export function buildResearchProgress(
  themes: ThemeAgentCard[],
): SourceProgressEvent[] {
  return themes.flatMap((theme) =>
    theme.sources.flatMap((source) => {
      const mid = Math.max(1, Math.round(source.maxItems * 0.35));
      const finalCount = Math.max(1, Math.round(source.maxItems * 0.72));
      return [
        { themeId: theme.id, sourceId: source.id, status: "running" as const, found: 0 },
        { themeId: theme.id, sourceId: source.id, status: "running" as const, found: mid },
        {
          themeId: theme.id,
          sourceId: source.id,
          status: "completed" as const,
          found: finalCount,
        },
      ];
    }),
  );
}

export function countFoundResults(themes: ThemeAgentCard[]): number {
  return themes.reduce(
    (sum, theme) =>
      sum + theme.sources.reduce((inner, source) => inner + (source.found ?? 0), 0),
    0,
  );
}

const SOURCE_TOTAL = {
  plan: "Research plan",
  running: "Running research",
  completed: "Completed research",
} as const;

const STATUS_COPY = {
  ready: "Ready",
  running: "Running",
  completed: "Completed",
  error: "Failed",
} as const;

function sourceKey(source: ThemeSourceMark): string {
  return source.sourceId ?? source.id;
}

function sourceChipCopy(source: ThemeSourceMark): string {
  const noun = sourceResultNoun(sourceKey(source));
  if (source.status === "running") {
    return source.found ? `${source.found} ${noun}…` : "collecting…";
  }
  if (source.status === "completed") {
    return `${source.found ?? 0} ${noun}`;
  }
  if (source.status === "error") return "failed";
  if (source.status === "ready") return "queued";
  return `${source.maxItems}`;
}

export function ResearchThemeBoard({
  phase,
  themes,
  stats,
  launchDisabled,
  onLaunch,
  onRefuse,
  onReset,
  onMaxItemsChange,
}: {
  phase: ResearchBoardPhase;
  themes: ThemeAgentCard[];
  stats?: { results?: number; duration?: string; sources?: string; cost?: string };
  launchDisabled?: boolean;
  onLaunch?: () => void;
  onRefuse?: () => void;
  onReset?: () => void;
  onMaxItemsChange?: (
    themeId: string,
    sourceId: string,
    maxItems: number,
  ) => void;
}) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const HeaderIcon =
    phase === "completed"
      ? Icons.check
      : phase === "running"
        ? Icons.loading
        : Icons.search;

  return (
    <div className="research-board">
      <div className="research-board-header">
        <div className="flex items-center gap-2">
          <HeaderIcon
            className={cn(
              "h-3.5 w-3.5",
              phase === "running" && "animate-spin",
              phase === "completed" && "text-success",
            )}
          />
          <p className="workspace-artifact-title">{SOURCE_TOTAL[phase]}</p>
        </div>
        {stats ? (
          <p className="research-board-meta">
            {stats.cost ? `${stats.cost}` : ""}
            {stats.results != null ? `${stats.cost ? " · " : ""}${stats.results} results` : ""}
            {stats.sources ? ` · ${stats.sources}` : ""}
            {stats.duration ? ` · ${stats.duration}` : ""}
          </p>
        ) : (
          <p className="research-board-meta">
            {phase === "plan"
              ? "Choose a result limit per source. App Store and Meta Ads: up to 50."
              : `${themes.length} themed agents`}
          </p>
        )}
      </div>

      <div className="research-board-list">
        {themes.map((theme) => {
          const status = themeStatusFromSources(theme.sources);
          return (
            <article key={theme.id} className="research-theme-row">
              <div className="research-theme-icon" aria-hidden="true">
                {theme.title.slice(0, 1)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="research-theme-head">
                  <h3 className="research-theme-title">{theme.title}</h3>
                  <span
                    className={cn(
                      "research-theme-status",
                      status === "completed" && "is-done",
                      status === "running" && "is-run",
                      status === "error" && "is-error",
                    )}
                  >
                    {status === "completed" ? (
                      <Icons.check className="h-3 w-3" />
                    ) : status === "running" ? (
                      <Icons.loading className="h-3 w-3 animate-spin" />
                    ) : null}
                    {STATUS_COPY[status]}
                  </span>
                </div>
                {phase === "plan" ? (
                  <div className="research-max-list">
                    {theme.sources.map((source) => (
                      <label key={source.id} className="research-max-field">
                        <SourceIcon sourceId={sourceKey(source)} label={source.label} />
                        <input
                          type="number"
                          min={1}
                          max={limitSourceItems(sourceKey(source), RESEARCH_MAX_SOURCES)}
                          value={source.maxItems}
                          aria-label={`${theme.title}: collect up to this many ${source.label} ${sourceResultNoun(sourceKey(source))}`}
                          onChange={(event) =>
                            onMaxItemsChange?.(
                              theme.id,
                              source.id,
                              limitSourceItems(sourceKey(source), Number(event.target.value)),
                            )
                          }
                        />
                        <span>{sourceResultNoun(sourceKey(source))}</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="research-source-caps">
                    {theme.sources.map((source) => (
                      <span
                        key={source.id}
                        className={cn(
                          "research-source-cap",
                          source.status === "running" && "is-run",
                          source.status === "completed" && "is-done",
                          (source.status === "ready" || !source.status) && "is-wait",
                          source.status === "error" && "is-error",
                        )}
                      >
                        <SourceIcon sourceId={sourceKey(source)} label={source.label} />
                        <span>{sourceChipCopy(source)}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {phase === "plan" ? (
        <div className="research-board-actions">
          {confirmDiscard ? (
            <>
              <button
                type="button"
                className="workspace-btn-secondary"
                onClick={() => setConfirmDiscard(false)}
              >
                Keep plan
              </button>
              <button
                type="button"
                className="workspace-btn-danger"
                onClick={onRefuse}
              >
                Discard plan
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="workspace-btn-secondary"
                onClick={() => setConfirmDiscard(true)}
              >
                Not now
              </button>
              <button
                type="button"
                className="workspace-btn"
                onClick={onLaunch}
                disabled={launchDisabled}
              >
                Launch
              </button>
            </>
          )}
        </div>
      ) : null}
      {phase === "completed" && onReset ? (
        <div className="research-board-actions">
          <button type="button" className="workspace-btn-secondary" onClick={onReset}>
            Reset plan
          </button>
        </div>
      ) : null}
    </div>
  );
}
