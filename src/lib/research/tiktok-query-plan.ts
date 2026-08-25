import type {
  TikTokIntentLane,
  TikTokQueryPlan,
  TikTokQueryPlanEntry,
} from "@/types";

export const TIKTOK_INTENT_LANES = [
  "pain",
  "desire",
  "workaround",
  "purchase-intent",
  "contradiction",
] as const satisfies readonly TikTokIntentLane[];

const RECENT_PASS = {
  sort: "LATEST",
  window: "PAST_MONTH",
} as const;

const DURABLE_PASS = {
  sort: "MOST_LIKED",
  window: "LAST_6_MONTHS",
} as const;

function assertValidQueries(
  queries: Array<{
    lane: TikTokIntentLane;
    text: string;
    language: string;
  }>,
): void {
  if (queries.length !== TIKTOK_INTENT_LANES.length) {
    throw new Error("TikTok query plan requires exactly five queries");
  }

  const lanes = new Set<TikTokIntentLane>();
  for (const query of queries) {
    if (!TIKTOK_INTENT_LANES.includes(query.lane)) {
      throw new Error(`Unsupported TikTok intent lane: ${query.lane}`);
    }
    if (lanes.has(query.lane)) {
      throw new Error("TikTok query plan requires one unique intent lane per query");
    }
    if (!query.text.trim() || !query.language.trim()) {
      throw new Error("TikTok query text and language must be non-empty");
    }
    lanes.add(query.lane);
  }

  if (TIKTOK_INTENT_LANES.some((lane) => !lanes.has(lane))) {
    throw new Error("TikTok query plan must include every intent lane");
  }
}

export function createTikTokQueryPlan(
  queries: Array<{
    lane: TikTokIntentLane;
    text: string;
    language: string;
  }>,
  provenance: TikTokQueryPlanEntry["provenance"],
): TikTokQueryPlan {
  assertValidQueries(queries);
  const byLane = new Map(queries.map((query) => [query.lane, query]));

  return {
    queries: TIKTOK_INTENT_LANES.map((lane) => {
      const query = byLane.get(lane)!;
      return {
        id: `tiktok-${lane}`,
        lane,
        text: query.text.trim(),
        language: query.language.trim(),
        provenance,
        recent: { ...RECENT_PASS },
        durable: { ...DURABLE_PASS },
      };
    }),
  };
}

export function isValidTikTokQueryPlan(
  value: unknown,
): value is TikTokQueryPlan {
  if (typeof value !== "object" || value === null) return false;
  const queries = (value as { queries?: unknown }).queries;
  if (!Array.isArray(queries)) return false;

  try {
    assertValidQueries(
      queries.map((query) => {
        if (typeof query !== "object" || query === null) {
          throw new Error("Invalid TikTok query");
        }
        const entry = query as Partial<TikTokQueryPlanEntry>;
        return {
          lane: entry.lane as TikTokIntentLane,
          text: entry.text ?? "",
          language: entry.language ?? "",
        };
      }),
    );
  } catch {
    return false;
  }

  return queries.every((query) => {
    const entry = query as Partial<TikTokQueryPlanEntry>;
    return (
      typeof entry.id === "string" &&
      (entry.provenance === "llm" || entry.provenance === "catalog") &&
      entry.recent?.sort === "LATEST" &&
      entry.recent.window === "PAST_MONTH" &&
      entry.durable?.sort === "MOST_LIKED" &&
      entry.durable.window === "LAST_6_MONTHS"
    );
  });
}

export function createCatalogTikTokQueryPlan(topic: string): TikTokQueryPlan {
  const cleanTopic = topic.trim();
  if (!cleanTopic) {
    throw new Error("TikTok catalog query plan requires a non-empty topic");
  }

  return createTikTokQueryPlan(
    [
      { lane: "pain", text: `${cleanTopic} problems frustrations`, language: "und" },
      { lane: "desire", text: `I wish there was ${cleanTopic}`, language: "und" },
      {
        lane: "workaround",
        text: `${cleanTopic} workaround alternative`,
        language: "und",
      },
      {
        lane: "purchase-intent",
        text: `${cleanTopic} worth buying best`,
        language: "und",
      },
      {
        lane: "contradiction",
        text: `${cleanTopic} useless scam not worth it`,
        language: "und",
      },
    ],
    "catalog",
  );
}

export function updateTikTokQueryText(
  plan: TikTokQueryPlan,
  queryId: string,
  text: string,
): TikTokQueryPlan {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error("TikTok query text must be non-empty");
  }
  if (!plan.queries.some((query) => query.id === queryId)) {
    throw new Error(`TikTok query not found: ${queryId}`);
  }

  return {
    queries: plan.queries.map((query) =>
      query.id === queryId ? { ...query, text: cleanText } : query,
    ),
  };
}
