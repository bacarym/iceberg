import type { SourceItem } from "@/types";
import type { SourceModule, FetchParams, SourceFetchResult } from "./types";
import { ApifyClient } from "./apify-client";

const DEFAULT_ACTOR_ID =
  process.env.APIFY_TWITTER_ACTOR_ID ?? "apidojo/tweet-scraper";

const APIFY_COMPUTE_COST_USD = 0.25;

interface TweetActorItem {
  id?: string;
  url?: string;
  text?: string;
  author?: {
    userName?: string;
    name?: string;
    followersCount?: number;
  };
  retweetCount?: number;
  replyCount?: number;
  likeCount?: number;
  viewCount?: number;
  createdAt?: string;
  lang?: string;
  hashtags?: string[];
}

interface ClientLike {
  runActor(
    actorId: string,
    input: unknown,
    opts?: { pollIntervalMs?: number; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<{ items: unknown[]; computeUnits: number }>;
}

export function createApifyTwitterSource(opts?: {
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
    id: "apify-twitter",
    displayName: "X / Twitter (via Apify)",

    estimateCost(params: FetchParams): number {
      const units = Math.max(0.03, (params.maxItems / 100) * 0.1);
      return units * APIFY_COMPUTE_COST_USD;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const client = clientFactory();
      const started = Date.now();
      const extra = (params.extraParams ?? {}) as Record<string, unknown>;

      const input = {
        searchTerms: [params.query],
        maxTweets: params.maxItems,
        sort: extra.sort ?? "Latest",
        tweetLanguage: extra.lang ?? "en",
        onlyVerifiedUsers: extra.onlyVerified ?? false,
      };

      const warnings: string[] = [];
      let rawItems: TweetActorItem[] = [];
      let computeUnits = 0;

      try {
        const result = await client.runActor(actorId, input, {
          timeoutMs: 3 * 60 * 1000,
          signal: params.signal,
        });
        rawItems = result.items as TweetActorItem[];
        computeUnits = result.computeUnits;
      } catch (err) {
        throw new Error(`apify-twitter fetch failed: ${(err as Error).message}`);
      }

      const items: SourceItem[] = rawItems
        .filter((t) => t.url && t.text)
        .slice(0, params.maxItems)
        .map((t) => ({
          title: (t.text as string).slice(0, 120) + ((t.text as string).length > 120 ? "…" : ""),
          url: t.url as string,
          content: t.text as string,
          author: t.author?.userName,
          score: t.likeCount,
          timestamp: t.createdAt,
          domain: "x.com",
          sourceId: "apify-twitter",
          meta: {
            retweets: t.retweetCount,
            replies: t.replyCount,
            views: t.viewCount,
            authorFollowers: t.author?.followersCount,
            hashtags: t.hashtags,
            actorId,
          },
        }));

      if (items.length === 0) {
        warnings.push("apify-twitter returned zero usable items");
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
