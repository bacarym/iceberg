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
    id: "reddit-discussions",
    name: "Reddit Discussions",
    emoji: "💬",
    sourceId: "apify-reddit",
    category: "discussions",
    description:
      "Captures Reddit threads where users share experience, reviews and thoughts.",
    queryTemplate: '"{topic}" (experience OR review OR thoughts OR honest)',
    sourceParams: {
      sort: "top",
      time: "year",
      maxItems: 15,
      includeComments: true,
    },
    intensityWeight: 0.8,
    minResultsToBeUseful: 4,
  },
  {
    id: "twitter-rants",
    name: "X/Twitter Rants",
    emoji: "🌋",
    sourceId: "apify-twitter",
    category: "complaints",
    description:
      "Finds negative X posts venting about the topic (hate, broken, awful) from the last 90 days.",
    queryTemplate:
      '"{topic}" (hate OR broken OR frustrated OR awful OR useless) -filter:replies',
    sourceParams: {
      maxItems: 100,
      sort: "Latest",
      lang: "en",
    },
    intensityWeight: 0.9,
    minResultsToBeUseful: 10,
  },
  {
    id: "twitter-discussions",
    name: "X/Twitter Discussions",
    emoji: "🗨️",
    sourceId: "apify-twitter",
    category: "discussions",
    description:
      "Captures non-reply X posts where users share experience or ask questions about the topic.",
    queryTemplate:
      '"{topic}" (experience OR review OR thoughts OR any) -filter:replies',
    sourceParams: {
      maxItems: 60,
      sort: "Latest",
      lang: "en",
    },
    intensityWeight: 0.7,
    minResultsToBeUseful: 8,
  },
  {
    id: "youtube-reviews",
    name: "YouTube Reviews",
    emoji: "📺",
    sourceId: "apify-youtube",
    category: "reviews",
    description:
      "Pulls YouTube reviews with transcripts and top comments to surface durable user feedback.",
    queryTemplate: "{topic} review OR honest opinion",
    sourceParams: {
      maxItems: 10,
      includeTranscripts: true,
      includeTopComments: true,
      maxComments: 20,
    },
    intensityWeight: 0.85,
    minResultsToBeUseful: 3,
  },
  {
    id: "hn-discussions",
    name: "Hacker News Discussions",
    emoji: "📰",
    sourceId: "hn-algolia",
    category: "discussions",
    description:
      "Searches Hacker News for tech-savvy discussions, Show/Ask HN, and long-form analyses.",
    queryTemplate: "{topic}",
    sourceParams: {
      maxItems: 20,
      tags: "story",
    },
    intensityWeight: 0.75,
    minResultsToBeUseful: 3,
  },
  {
    id: "producthunt-launches",
    name: "Product Hunt Competitors",
    emoji: "🚀",
    sourceId: "apify-producthunt",
    category: "comparisons",
    description:
      "Finds Product Hunt launches adjacent to the topic — competitor surface, positioning signals.",
    queryTemplate: "{topic}",
    sourceParams: {
      maxItems: 15,
      includeComments: true,
    },
    intensityWeight: 0.6,
    minResultsToBeUseful: 3,
  },
  {
    id: "tiktok-signal-intelligence",
    name: "TikTok Signal Intelligence",
    emoji: "🎵",
    sourceId: "apify-tiktok",
    category: "discussions",
    description:
      "Finds recurring TikTok demand, pain, workaround, purchase, and contradiction signals, then validates them across independent creators.",
    queryTemplate: "{topic}",
    sourceParams: {
      maxItems: 100,
    },
    intensityWeight: 0.8,
    minResultsToBeUseful: 3,
    availableModes: ["deep"],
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

export function findAgentsByCategory(
  category: AgentDefinition["category"],
): AgentDefinition[] {
  return AGENT_CATALOG.filter((a) => a.category === category);
}
