import { getAgentById } from "./catalog";
import { estimateRunCost } from "./cost-estimator";
import { isMarketSource, limitSourceItems } from "./source-availability";
import type { ThemeAgentCard, ThemeSourceMark, ThemeSourceStatus } from "@/components/chat/research-theme-board";
import type { AgentRunStatus, PlannedAgent, ResearchRun, SourceId } from "@/types";

export const RESEARCH_MAX_SOURCES = 1000;

export function clampMaxSources(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(RESEARCH_MAX_SOURCES, Math.max(1, Math.round(value)));
}

export function themeStatusFromSources(
  sources: ThemeSourceMark[],
): ThemeSourceStatus {
  const statuses = sources.map((source) => source.status ?? "ready");
  const pending = statuses.some((status) => status === "ready");
  const running = statuses.some((status) => status === "running");
  const done = statuses.some((status) => status === "completed");
  const failed = statuses.some((status) => status === "error");

  if (running || ((done || failed) && pending)) return "running";
  if (!pending && !running && (done || failed)) {
    return done ? "completed" : "error";
  }
  return "ready";
}

const SOURCE_LABELS: Record<SourceId, string> = {
  "apify-reddit": "Reddit",
  "apify-twitter": "X",
  "apify-youtube": "YouTube",
  "app-store": "App Store",
  "apify-meta-ads": "Meta Ads",
  "apify-producthunt": "Product Hunt",
  "apify-tiktok": "TikTok",
  "hn-algolia": "Hacker News",
  tavily: "Web",
};

function mapAgentStatus(status: AgentRunStatus): ThemeSourceStatus {
  if (status === "running") return "running";
  if (status === "done") return "completed";
  if (status === "error") return "error";
  return "ready";
}

export function agentMaxItems(agent: PlannedAgent): number {
  const override = agent.sourceParamsOverride?.maxItems;
  if (typeof override === "number") return limitSourceItems(agent.sourceId, override);
  const catalogMax = getAgentById(agent.agentDefId)?.sourceParams.maxItems;
  if (typeof catalogMax === "number") return limitSourceItems(agent.sourceId, catalogMax);
  return 20;
}

export function themesFromAgents(agents: PlannedAgent[]): ThemeAgentCard[] {
  const groups = new Map<string, { title: string; agents: PlannedAgent[] }>();
  for (const agent of agents) {
    const id = agent.themeId ?? `solo-${agent.id}`;
    const title = agent.themeTitle ?? agent.focus;
    const group = groups.get(id) ?? { title, agents: [] };
    group.agents.push(agent);
    groups.set(id, group);
  }

  return [...groups.entries()].map(([id, group]) => {
    const sources: ThemeSourceMark[] = group.agents.map((agent) => ({
      id: agent.id,
      sourceId: agent.sourceId,
      label: [SOURCE_LABELS[agent.sourceId], isMarketSource(agent.sourceId) ? agent.sourceParamsOverride?.country : undefined].filter(Boolean).join(" · "),
      maxItems: agentMaxItems(agent),
      status: mapAgentStatus(agent.status),
      found: agent.result?.itemsCount,
    }));
    return {
      id,
      title: group.title,
      status: themeStatusFromSources(sources),
      sources,
    };
  });
}

export function countFoundResults(themes: ThemeAgentCard[]): number {
  return themes.reduce(
    (sum, theme) =>
      sum + theme.sources.reduce((inner, source) => inner + (source.found ?? 0), 0),
    0,
  );
}

export function applyMaxItemsToRun(
  run: ResearchRun,
  agentId: string,
  maxItems: number,
): ResearchRun {
  const agents = run.agents.map((agent) =>
    agent.id !== agentId
      ? agent
      : {
          ...agent,
          sourceParamsOverride: {
            ...agent.sourceParamsOverride,
            maxItems: limitSourceItems(agent.sourceId, maxItems),
          },
        },
  );
  const estimate = estimateRunCost({ agents, mode: run.mode });
  return {
    ...run,
    agents,
    estimatedCostUsd: estimate.totalCostUsd,
    estimatedDurationSec: estimate.estimatedDurationSec,
  };
}

export function announceThemedPlan(themes: ThemeAgentCard[], french = false): string {
  const titles = themes.map((theme) => theme.title).join(", ");
  return french
    ? `Voici les recherches prévues : ${titles}. Aucune collecte n’a encore eu lieu. Les pistes d’apps viendront des résultats. Tu peux ajuster les quantités ou modifier le plan dans le chat avant de lancer.`
    : `Planned searches: ${titles}. No evidence has been collected yet. App opportunities will come from the results. You can adjust result limits or revise the plan in chat before launching.`;
}

export function formatPlanForRevision(run: ResearchRun): string {
  return themesFromAgents(run.agents)
    .map((theme) => {
      const sources = theme.sources
        .map((source) => {
          const agent = run.agents.find((item) => item.id === source.id);
          return `- ${agent?.agentDefId ?? source.sourceId}: up to ${source.maxItems} (${agent?.query ?? ""})${agent?.sourceParamsOverride?.country ? `; country: ${agent.sourceParamsOverride.country}` : ""}`;
        })
        .join("\n");
      return `Theme "${theme.title}":\n${sources}`;
    })
    .join("\n\n");
}
