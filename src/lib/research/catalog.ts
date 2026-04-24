import type { AgentDefinition, SourceId } from "@/types";

export const AGENT_CATALOG: AgentDefinition[] = [
  {
    id: "reddit-complaints",
    name: "Reddit Complaints Hunter",
    emoji: "😤",
    sourceId: "apify-reddit",
    category: "complaints",
    description:
      "Scrapes Reddit threads where users complain or report problems about the topic.",
    queryTemplate:
      '"{topic}" (problems OR issues OR frustrated OR broken OR scam)',
    sourceParams: {
      sort: "top",
      time: "year",
      maxItems: 20,
      includeComments: true,
    },
    intensityWeight: 1.0,
    minResultsToBeUseful: 5,
  },
  {
    id: "generic-web",
    name: "Generic Web Search",
    emoji: "🌐",
    sourceId: "tavily",
    category: "discussions",
    description:
      "Broad web search via Tavily for pages not covered by specialized scrapers.",
    queryTemplate: "{topic} problems OR complaints -site:reddit.com -site:x.com",
    sourceParams: {
      maxItems: 10,
      searchDepth: "advanced",
    },
    intensityWeight: 0.6,
    minResultsToBeUseful: 3,
  },
];

export function getAgentById(id: string): AgentDefinition | undefined {
  return AGENT_CATALOG.find((a) => a.id === id);
}

export function findAgentsBySource(sourceId: SourceId): AgentDefinition[] {
  return AGENT_CATALOG.filter((a) => a.sourceId === sourceId);
}
