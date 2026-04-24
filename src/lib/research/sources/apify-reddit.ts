import type { SourceItem } from "@/types";
import type { SourceModule, FetchParams, SourceFetchResult } from "./types";
import { ApifyClient } from "./apify-client";

const DEFAULT_ACTOR_ID =
  process.env.APIFY_REDDIT_ACTOR_ID ?? "trudax/reddit-scraper";

const APIFY_COMPUTE_COST_USD = 0.25;

interface RedditActorItem {
  title?: string;
  url?: string;
  body?: string;
  author?: string;
  upVotes?: number;
  createdAt?: string;
  numberOfComments?: number;
  comments?: Array<{
    body?: string;
    author?: string;
    upVotes?: number;
    createdAt?: string;
  }>;
}

interface ClientLike {
  runActor(
    actorId: string,
    input: unknown,
    opts?: { pollIntervalMs?: number; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<{ items: unknown[]; computeUnits: number }>;
}

export function createApifyRedditSource(opts?: {
  actorId?: string;
  client?: ClientLike;
}): SourceModule {
  const actorId = opts?.actorId ?? DEFAULT_ACTOR_ID;
  const clientFactory = (): ClientLike => {
    if (opts?.client) return opts.client;
    const key = process.env.APIFY_API_KEY;
    if (!key) throw new Error("APIFY_API_KEY not set in env");
    return new ApifyClient(key);
  };

  return {
    id: "apify-reddit",
    displayName: "Reddit (via Apify)",

    estimateCost(params: FetchParams): number {
      const units = Math.max(0.02, (params.maxItems / 20) * 0.05);
      return units * APIFY_COMPUTE_COST_USD;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const client = clientFactory();
      const started = Date.now();
      const extra = (params.extraParams ?? {}) as Record<string, unknown>;

      const input = {
        searches: [params.query],
        sort: extra.sort ?? "top",
        time: extra.time ?? "year",
        maxItems: params.maxItems,
        maxComments: extra.maxComments ?? 10,
        includeComments: extra.includeComments ?? true,
      };

      const warnings: string[] = [];
      let rawItems: RedditActorItem[] = [];
      let computeUnits = 0;

      try {
        const result = await client.runActor(actorId, input, {
          timeoutMs: 3 * 60 * 1000,
          signal: params.signal,
        });
        rawItems = result.items as RedditActorItem[];
        computeUnits = result.computeUnits;
      } catch (err) {
        throw new Error(`apify-reddit fetch failed: ${(err as Error).message}`);
      }

      const items: SourceItem[] = rawItems
        .filter((i) => i.url && i.title)
        .slice(0, params.maxItems)
        .map((i) => {
          const commentsText = (i.comments ?? [])
            .map((c) => `[${c.author ?? "anon"} (${c.upVotes ?? 0})]: ${c.body ?? ""}`)
            .join("\n");
          const content = [i.body ?? "", commentsText].filter(Boolean).join("\n\n---\n\n");
          return {
            title: i.title as string,
            url: i.url as string,
            content,
            author: i.author,
            score: i.upVotes,
            timestamp: i.createdAt,
            domain: "reddit.com",
            sourceId: "apify-reddit",
            meta: {
              commentsCount: i.numberOfComments,
              actorId,
            },
          };
        });

      if (items.length === 0) {
        warnings.push("apify-reddit returned zero usable items");
      }

      return {
        items,
        costUsd: computeUnits * APIFY_COMPUTE_COST_USD,
        durationMs: Date.now() - started,
        warnings,
      };
    },
  };
}
