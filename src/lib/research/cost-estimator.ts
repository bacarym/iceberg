import type { PlannedAgent, SourceId, ResearchRun } from "@/types";
import { limitSourceItems } from "./source-availability";

// Coarse cost and duration tables per source. Calibrated so "quick" mode (3 agents,
// lower maxItems) stays under $0.30 and "deep" mode (6-8 agents, higher maxItems)
// stays under $1.50 — matching the spec §6.5 targets.
// Costs are USD-per-item; durations are seconds-per-fetch.

const COST_PER_ITEM_USD: Record<SourceId, number> = {
  "apify-reddit": 0.006,
  "apify-twitter": 0.003,
  "apify-youtube": 0.02,
  "app-store": 0,
  "apify-meta-ads": 0.0058,
  "apify-producthunt": 0.005,
  "apify-tiktok": 0,
  "hn-algolia": 0,
  tavily: 0.0005,
};

const BASE_DURATION_SEC: Record<SourceId, number> = {
  "apify-reddit": 25,
  "apify-twitter": 30,
  "apify-youtube": 60,
  "app-store": 20,
  "apify-meta-ads": 45,
  "apify-producthunt": 20,
  "apify-tiktok": 240,
  "hn-algolia": 3,
  tavily: 5,
};

function maxItemsFor(agent: PlannedAgent, mode: "quick" | "deep"): number {
  const override = agent.sourceParamsOverride?.maxItems;
  if (typeof override === "number" && override > 0) return override;
  return mode === "quick" ? 10 : 20;
}

export interface AgentCostEstimate {
  agentId: string;
  costUsd: number;
  durationSec: number;
}

export interface RunCostEstimate {
  totalCostUsd: number;
  estimatedDurationSec: number; // wall-clock; agents run in parallel
  perAgent: AgentCostEstimate[];
}

export function estimateAgentCost(
  agent: PlannedAgent,
  mode: "quick" | "deep",
): AgentCostEstimate {
  if (agent.sourceId === "apify-tiktok") {
    return { agentId: agent.id, costUsd: 5, durationSec: 240 };
  }
  const maxItems = limitSourceItems(agent.sourceId, maxItemsFor(agent, mode));
  const costPerItem = COST_PER_ITEM_USD[agent.sourceId] ?? 0.005;
  const baseDuration = BASE_DURATION_SEC[agent.sourceId] ?? 20;
  // Duration grows sub-linearly with maxItems: we assume 50% of max adds a modest overhead.
  const durationSec = Math.round(baseDuration + (maxItems / 20) * 10);
  const costUsd = Math.max(0, costPerItem * maxItems);
  return { agentId: agent.id, costUsd, durationSec };
}

export function estimateRunCost(
  run: Pick<ResearchRun, "agents" | "mode">,
): RunCostEstimate {
  const perAgent = run.agents.map((a) => estimateAgentCost(a, run.mode));
  const totalCostUsd = perAgent.reduce((s, a) => s + a.costUsd, 0);
  // Agents run in parallel → wall-clock = max agent duration.
  const estimatedDurationSec = perAgent.reduce(
    (max, a) => Math.max(max, a.durationSec),
    0,
  );
  return { totalCostUsd, estimatedDurationSec, perAgent };
}

export function formatCost(usd: number): string {
  if (usd < 0.01) return "<$0.01";
  if (usd < 1) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(2)}`;
}

export function formatDuration(sec: number): string {
  if (sec < 60) return `~${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s === 0 ? `~${m}m` : `~${m}m ${s}s`;
}
