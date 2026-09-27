import type {
  AgentRunResult,
  PlannedAgent,
  ResearchRun,
  ResearchReport,
  SourceId,
  SourceItem,
  TikTokSignalFacts,
} from "@/types";
import { resolveAppModelIdStrict } from "@/lib/llm/models";
import { mutateRun } from "./run-store";
import { getSource } from "./sources";
import { getAgentAvailabilityError } from "./source-availability";
import {
  assertValidPlannedAgent,
  assertValidResearchRun,
  getAgentSourceSelectionError,
} from "./validation";

export interface OrchestratorHooks {
  analyzeAgent: (
    agent: PlannedAgent,
    items: AgentRunResult["items"],
    tiktokSignalFacts?: TikTokSignalFacts,
  ) => Promise<AgentRunResult["analysis"] | undefined>;
  synthesize: (run: ResearchRun) => Promise<ResearchReport>;
}

function now(): string {
  return new Date().toISOString();
}

const FALLBACK_DOMAINS: Partial<Record<SourceId, string[]>> = {
  "apify-reddit": ["reddit.com"],
  "apify-twitter": ["x.com", "twitter.com"],
  "apify-youtube": ["youtube.com"],
  "app-store": ["apps.apple.com", "itunes.apple.com"],
  "apify-meta-ads": ["facebook.com"],
  "apify-tiktok": ["tiktok.com"],
};

function buildFallbackQuery(agent: PlannedAgent): string {
  const siteFilter = FALLBACK_DOMAINS[agent.sourceId]
    ?.map((domain) => `site:${domain}`).join(" OR ");
  // Strip original site: operators from the agent's query to avoid double-filtering,
  // then append our target site filter if the agent had one by convention.
  const cleaned = agent.query.replace(/\bsite:[^\s]+/gi, "").trim();
  return siteFilter ? `${cleaned} ${siteFilter}` : cleaned;
}

function restrictFallbackItems(
  items: SourceItem[],
  sourceId: SourceId,
): SourceItem[] {
  const domains = FALLBACK_DOMAINS[sourceId] ?? [];
  return items.filter((item) => {
    try {
      const url = new URL(item.url);
      return (
        (url.protocol === "https:" || url.protocol === "http:") &&
        (sourceId !== "apify-meta-ads" || /^\/ads\/library\/?$/.test(url.pathname)) &&
        domains.some((domain) =>
          url.hostname === domain || url.hostname.endsWith(`.${domain}`),
        )
      );
    } catch {
      return false;
    }
  }).map((item) => {
    // A search-wide answer may include evidence from results we just excluded.
    const meta = { ...item.meta };
    delete meta.tavilyAnswer;
    return { ...item, meta: Object.keys(meta).length ? meta : undefined };
  });
}

// Threshold below which we consider a primary fetch as "empty enough" to fall back.
// We only fall back on empty results, not on low-quality hits — parsing + analysis
// can still extract value from 1-2 items.
const EMPTY_FALLBACK_THRESHOLD = 1;

function isCancelled(run: ResearchRun, signal?: AbortSignal): boolean {
  return run.status === "cancelled" || signal?.aborted === true;
}

function normalizeRunBoundary(run: ResearchRun): void {
  run.modelId = resolveAppModelIdStrict(
    (run as { modelId?: unknown }).modelId,
  );
  assertValidResearchRun(run);
}

async function persistUnlessCancelled(
  run: ResearchRun,
  signal?: AbortSignal,
): Promise<boolean> {
  if (isCancelled(run, signal)) return false;
  let written = false;
  await mutateRun(run.id, (persisted) => {
    if (persisted?.status === "cancelled" || signal?.aborted) {
      run.status = "cancelled";
      return undefined;
    }
    written = true;
    return run;
  });
  return written;
}

function sourceFailureMetadata(error: unknown): {
  costUsd: number;
  warnings: string[];
} {
  if (typeof error !== "object" || error === null) {
    return { costUsd: 0, warnings: [] };
  }
  const candidate = error as { costUsd?: unknown; warnings?: unknown };
  return {
    costUsd:
      typeof candidate.costUsd === "number" &&
      Number.isFinite(candidate.costUsd) &&
      candidate.costUsd >= 0
        ? candidate.costUsd
        : 0,
    warnings: Array.isArray(candidate.warnings)
      ? candidate.warnings.filter(
          (warning): warning is string => typeof warning === "string",
        )
      : [],
  };
}

async function persistCancelledAgentCost(
  runId: string,
  agentId: string,
  costUsd: number,
  warnings: string[],
): Promise<void> {
  if (costUsd <= 0 && warnings.length === 0) return;
  await mutateRun(runId, (persisted) => {
    if (!persisted) return undefined;
    const persistedAgent = persisted.agents.find((agent) => agent.id === agentId);
    if (!persistedAgent) return undefined;

    const previous = persistedAgent.result;
    persistedAgent.result = {
      ...(previous ?? {}),
      itemsCount: previous?.itemsCount ?? 0,
      durationMs: previous?.durationMs ?? 0,
      costEstimateUsd: Math.max(previous?.costEstimateUsd ?? 0, costUsd),
      items: previous?.items ?? [],
      warnings: [...new Set([...(previous?.warnings ?? []), ...warnings])],
    };
    persisted.actualCostUsd = persisted.agents.reduce(
      (total, current) => total + (current.result?.costEstimateUsd ?? 0),
      0,
    );
    return persisted;
  });
}

async function handleCancellation(
  run: ResearchRun,
  agent: PlannedAgent,
  costUsd: number,
  warnings: string[],
  signal?: AbortSignal,
): Promise<boolean> {
  if (!isCancelled(run, signal)) return false;
  await persistCancelledAgentCost(run.id, agent.id, costUsd, warnings);
  return true;
}

export async function runSingleAgent(
  run: ResearchRun,
  agent: PlannedAgent,
  hooks: OrchestratorHooks,
  signal?: AbortSignal,
): Promise<void> {
  normalizeRunBoundary(run);
  assertValidPlannedAgent(agent);
  const availabilityError = getAgentAvailabilityError(agent);
  if (availabilityError) throw new Error(availabilityError);
  const selectionError = getAgentSourceSelectionError(agent, run);
  if (selectionError) throw new Error(selectionError);
  if (isCancelled(run, signal)) return;
  agent.status = "running";
  if (!(await persistUnlessCancelled(run, signal))) return;

  const started = Date.now();
  const maxItems =
    (agent.sourceParamsOverride?.maxItems as number | undefined) ??
    (run.mode === "quick" ? 10 : 20);

  let items: SourceItem[] = [];
  let costUsd = 0;
  const warnings: string[] = [];
  let fallbackUsed: SourceId | undefined;
  let tiktokSignalFacts: TikTokSignalFacts | undefined;
  let primaryError: Error | undefined;

  // 1. Try the primary source.
  try {
    const source = getSource(agent.sourceId);
    const primary = await source.fetch({
      query: agent.query,
      maxItems,
      extraParams: agent.sourceParamsOverride,
      tiktokQueryPlan: agent.tiktokQueryPlan,
      signal,
    });
    items = primary.items;
    costUsd = primary.costUsd;
    warnings.push(...primary.warnings);
    tiktokSignalFacts = primary.tiktokSignalFacts;
  } catch (err) {
    const failure = sourceFailureMetadata(err);
    costUsd = Math.max(costUsd, failure.costUsd);
    warnings.push(...failure.warnings);
    if (await handleCancellation(run, agent, costUsd, warnings, signal)) return;
    primaryError = err as Error;
    warnings.push(`Primary source ${agent.sourceId} failed: ${primaryError.message}`);
  }

  // Explicit source selections require permission to use the web provider.
  // Legacy runs retain their original fallback policy.
  const fallbackAllowed = run.allowWebFallback === true ||
    (run.allowedSources === undefined && run.allowWebFallback === undefined);
  const shouldFallback =
    fallbackAllowed &&
    agent.sourceId !== "tavily" &&
    (primaryError !== undefined || items.length < EMPTY_FALLBACK_THRESHOLD);

  if (shouldFallback && !isCancelled(run, signal)) {
    try {
      const tavily = getSource("tavily");
      const fb = await tavily.fetch({
        query: buildFallbackQuery(agent),
        maxItems,
        extraParams: { searchDepth: "advanced" },
        signal,
      });
      costUsd += fb.costUsd;
      const fallbackItems = restrictFallbackItems(fb.items, agent.sourceId);
      if (fallbackItems.length < fb.items.length) {
        warnings.push("Excluded web fallback results outside the selected platform.");
      }
      if (fallbackItems.length > items.length) {
        items = fallbackItems;
        fallbackUsed = "tavily";
        if (agent.sourceId === "apify-tiktok") {
          tiktokSignalFacts = {
            nativeMetricsAvailable: false,
            partial: true,
            videosObserved: 0,
            independentCreators: 0,
            commentsObserved: 0,
            observed: ["Native TikTok metrics were unavailable."],
            strongestVideoUrls: [],
            evidenceLevel: "insufficient",
          };
        }
        warnings.push(`Fell back to Tavily (${fallbackItems.length} items)`);
      } else {
        warnings.push("Tavily fallback also returned no items");
      }
    } catch (fbErr) {
      if (await handleCancellation(run, agent, costUsd, warnings, signal)) return;
      warnings.push(`Tavily fallback failed: ${(fbErr as Error).message}`);
    }
  }

  // 3. If we still have nothing AND the primary errored, this agent is a full failure.
  if (items.length === 0 && primaryError) {
    if (await handleCancellation(run, agent, costUsd, warnings, signal)) return;
    agent.status = "error";
    agent.result = {
      itemsCount: 0,
      durationMs: Date.now() - started,
      costEstimateUsd: costUsd,
      items: [],
      error: primaryError.message,
      warnings,
      fallbackUsed,
      tiktokSignalFacts,
    };
    await persistUnlessCancelled(run, signal);
    return;
  }

  // 4. Analyze whatever we got (possibly via fallback).
  try {
    if (await handleCancellation(run, agent, costUsd, warnings, signal)) return;
    const analysis = await hooks.analyzeAgent(agent, items, tiktokSignalFacts);
    if (await handleCancellation(run, agent, costUsd, warnings, signal)) return;
    agent.result = {
      itemsCount: items.length,
      durationMs: Date.now() - started,
      costEstimateUsd: costUsd,
      items,
      analysis,
      warnings,
      fallbackUsed,
      tiktokSignalFacts,
    };
    agent.status = "done";
  } catch (analysisErr) {
    if (await handleCancellation(run, agent, costUsd, warnings, signal)) return;
    agent.status = "error";
    agent.result = {
      itemsCount: items.length,
      durationMs: Date.now() - started,
      costEstimateUsd: costUsd,
      items,
      error: `analysis failed: ${(analysisErr as Error).message}`,
      warnings,
      fallbackUsed,
      tiktokSignalFacts,
    };
  }
  if (await handleCancellation(run, agent, costUsd, warnings, signal)) return;
  await persistUnlessCancelled(run, signal);
}

/**
 * Compute final run status (done / partial / failed) from its current agent
 * statuses, resynthesize the report when at least one agent succeeded, and
 * persist the updated run. Shared by `runPlan` (full-plan execution) and the
 * single-agent rerun/add-agent paths so both flows converge on the same
 * finalization behavior.
 */
export async function finalizeRunState(
  run: ResearchRun,
  hooks: OrchestratorHooks,
  signal?: AbortSignal,
): Promise<void> {
  normalizeRunBoundary(run);
  if (isCancelled(run, signal)) return;
  const successCount = run.agents.filter((a) => a.status === "done").length;
  run.actualCostUsd = run.agents.reduce(
    (sum, a) => sum + (a.result?.costEstimateUsd ?? 0),
    0,
  );

  if (successCount === 0) {
    delete run.report;
    delete run.error;
    run.status = "failed";
  } else {
    try {
      if (isCancelled(run, signal)) return;
      const report = await hooks.synthesize(run);
      if (isCancelled(run, signal)) return;
      run.report = report;
      delete run.error;
      run.status = successCount < run.agents.length ? "partial" : "done";
    } catch (err) {
      delete run.report;
      run.error = `synthesis failed: ${(err as Error).message}`;
      run.status = "failed";
    }
  }

  run.completedAt = now();
  if (isCancelled(run, signal)) return;
  await persistUnlessCancelled(run, signal);
}

export async function runPlan(
  run: ResearchRun,
  hooks: OrchestratorHooks,
  signal?: AbortSignal,
): Promise<void> {
  normalizeRunBoundary(run);
  if (isCancelled(run, signal)) return;
  run.status = "running";
  run.startedAt = now();
  await persistUnlessCancelled(run, signal);

  await Promise.all(
    run.agents.map((a) => runSingleAgent(run, a, hooks, signal)),
  );

  await finalizeRunState(run, hooks, signal);
}
