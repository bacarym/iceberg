import type {
  AgentRunResult,
  PlannedAgent,
  ResearchRun,
  ResearchReport,
  SourceId,
  SourceItem,
} from "@/types";
import { writeRun } from "./run-store";
import { getSource } from "./sources";

export interface OrchestratorHooks {
  analyzeAgent: (
    agent: PlannedAgent,
    items: AgentRunResult["items"],
  ) => Promise<AgentRunResult["analysis"] | undefined>;
  synthesize: (run: ResearchRun) => Promise<ResearchReport>;
}

function now(): string {
  return new Date().toISOString();
}

// Map an Apify source to an equivalent Tavily `site:` query for fallback.
const FALLBACK_SITE_FILTER: Partial<Record<SourceId, string>> = {
  "apify-reddit": "site:reddit.com",
  "apify-twitter": "site:x.com OR site:twitter.com",
  "apify-youtube": "site:youtube.com",
  "apify-producthunt": "site:producthunt.com",
  "hn-algolia": "site:news.ycombinator.com",
};

function buildFallbackQuery(agent: PlannedAgent): string {
  const siteFilter = FALLBACK_SITE_FILTER[agent.sourceId];
  // Strip original site: operators from the agent's query to avoid double-filtering,
  // then append our target site filter if the agent had one by convention.
  const cleaned = agent.query.replace(/\bsite:[^\s]+/gi, "").trim();
  return siteFilter ? `${cleaned} ${siteFilter}` : cleaned;
}

// Threshold below which we consider a primary fetch as "empty enough" to fall back.
// We only fall back on empty results, not on low-quality hits — parsing + analysis
// can still extract value from 1-2 items.
const EMPTY_FALLBACK_THRESHOLD = 1;

export async function runSingleAgent(
  run: ResearchRun,
  agent: PlannedAgent,
  hooks: OrchestratorHooks,
): Promise<void> {
  agent.status = "running";
  await writeRun(run);

  const started = Date.now();
  const maxItems =
    (agent.sourceParamsOverride?.maxItems as number | undefined) ??
    (run.mode === "quick" ? 10 : 20);

  let items: SourceItem[] = [];
  let costUsd = 0;
  const warnings: string[] = [];
  let fallbackUsed: SourceId | undefined;
  let primaryError: Error | undefined;

  // 1. Try the primary source.
  try {
    const source = getSource(agent.sourceId);
    const primary = await source.fetch({
      query: agent.query,
      maxItems,
      extraParams: agent.sourceParamsOverride,
    });
    items = primary.items;
    costUsd = primary.costUsd;
    warnings.push(...primary.warnings);
  } catch (err) {
    primaryError = err as Error;
    warnings.push(`Primary source ${agent.sourceId} failed: ${primaryError.message}`);
  }

  // 2. Auto-fallback to Tavily if primary is non-Tavily AND the primary was
  //    either an error or returned too few items. Tavily itself never falls back.
  const shouldFallback =
    agent.sourceId !== "tavily" &&
    (primaryError !== undefined || items.length < EMPTY_FALLBACK_THRESHOLD);

  if (shouldFallback) {
    try {
      const tavily = getSource("tavily");
      const fb = await tavily.fetch({
        query: buildFallbackQuery(agent),
        maxItems,
        extraParams: { searchDepth: "advanced" },
      });
      if (fb.items.length > items.length) {
        items = fb.items;
        costUsd += fb.costUsd;
        fallbackUsed = "tavily";
        warnings.push(`Fell back to Tavily (${fb.items.length} items)`);
      } else {
        warnings.push("Tavily fallback also returned no items");
      }
    } catch (fbErr) {
      warnings.push(`Tavily fallback failed: ${(fbErr as Error).message}`);
    }
  }

  // 3. If we still have nothing AND the primary errored, this agent is a full failure.
  if (items.length === 0 && primaryError) {
    agent.status = "error";
    agent.result = {
      itemsCount: 0,
      durationMs: Date.now() - started,
      costEstimateUsd: costUsd,
      items: [],
      error: primaryError.message,
      warnings,
      fallbackUsed,
    };
    await writeRun(run);
    return;
  }

  // 4. Analyze whatever we got (possibly via fallback).
  try {
    const analysis = await hooks.analyzeAgent(agent, items);
    agent.result = {
      itemsCount: items.length,
      durationMs: Date.now() - started,
      costEstimateUsd: costUsd,
      items,
      analysis,
      warnings,
      fallbackUsed,
    };
    agent.status = "done";
  } catch (analysisErr) {
    agent.status = "error";
    agent.result = {
      itemsCount: items.length,
      durationMs: Date.now() - started,
      costEstimateUsd: costUsd,
      items,
      error: `analysis failed: ${(analysisErr as Error).message}`,
      warnings,
      fallbackUsed,
    };
  }
  await writeRun(run);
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
): Promise<void> {
  const successCount = run.agents.filter((a) => a.status === "done").length;
  run.actualCostUsd = run.agents.reduce(
    (sum, a) => sum + (a.result?.costEstimateUsd ?? 0),
    0,
  );

  if (successCount === 0) {
    run.status = "failed";
  } else {
    try {
      run.report = await hooks.synthesize(run);
    } catch (err) {
      run.error = `synthesis failed: ${(err as Error).message}`;
    }
    run.status = successCount < run.agents.length ? "partial" : "done";
  }

  run.completedAt = now();
  await writeRun(run);
}

export async function runPlan(
  run: ResearchRun,
  hooks: OrchestratorHooks,
): Promise<void> {
  run.status = "running";
  run.startedAt = now();
  await writeRun(run);

  await Promise.all(run.agents.map((a) => runSingleAgent(run, a, hooks)));

  await finalizeRunState(run, hooks);
}
