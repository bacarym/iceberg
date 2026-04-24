import type { SourceItem } from "@/types";
import type { SourceModule, FetchParams, SourceFetchResult } from "./types";
import { ApifyClient } from "./apify-client";

const DEFAULT_ACTOR_ID =
  process.env.APIFY_YOUTUBE_ACTOR_ID ?? "streamers/youtube-scraper";

const APIFY_COMPUTE_COST_USD = 0.25;

interface YouTubeComment {
  author?: string;
  text?: string;
  likes?: number;
  publishedAt?: string;
}

interface YouTubeActorItem {
  url?: string;
  title?: string;
  id?: string;
  channelName?: string;
  channelUrl?: string;
  viewCount?: number;
  likes?: number;
  commentsCount?: number;
  date?: string;
  duration?: string;
  description?: string;
  subtitles?: string;
  topComments?: YouTubeComment[];
}

interface ClientLike {
  runActor(
    actorId: string,
    input: unknown,
    opts?: { pollIntervalMs?: number; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<{ items: unknown[]; computeUnits: number }>;
}

export function createApifyYouTubeSource(opts?: {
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
    id: "apify-youtube",
    displayName: "YouTube (via Apify)",

    estimateCost(params: FetchParams): number {
      const units = Math.max(0.05, (params.maxItems / 10) * 0.15);
      return units * APIFY_COMPUTE_COST_USD;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const client = clientFactory();
      const started = Date.now();
      const extra = (params.extraParams ?? {}) as Record<string, unknown>;

      const input = {
        searchQueries: [params.query],
        maxResults: params.maxItems,
        includeTranscripts: extra.includeTranscripts ?? true,
        includeTopComments: extra.includeTopComments ?? true,
        maxComments: extra.maxComments ?? 20,
      };

      const warnings: string[] = [];
      let rawItems: YouTubeActorItem[] = [];
      let computeUnits = 0;

      try {
        const result = await client.runActor(actorId, input, {
          timeoutMs: 5 * 60 * 1000,
          signal: params.signal,
        });
        rawItems = result.items as YouTubeActorItem[];
        computeUnits = result.computeUnits;
      } catch (err) {
        throw new Error(`apify-youtube fetch failed: ${(err as Error).message}`);
      }

      const items: SourceItem[] = rawItems
        .filter((v) => v.url && v.title)
        .slice(0, params.maxItems)
        .map((v) => {
          const commentsText = (v.topComments ?? [])
            .map(
              (c) =>
                `[${c.author ?? "anon"} (${c.likes ?? 0} likes)]: ${c.text ?? ""}`,
            )
            .join("\n");
          const content = [
            v.description ?? "",
            v.subtitles ? `Transcript excerpt: ${v.subtitles}` : "",
            commentsText ? `\nTop comments:\n${commentsText}` : "",
          ]
            .filter(Boolean)
            .join("\n\n");

          return {
            title: v.title as string,
            url: v.url as string,
            content,
            author: v.channelName,
            score: v.viewCount,
            timestamp: v.date,
            domain: "youtube.com",
            sourceId: "apify-youtube",
            meta: {
              videoId: v.id,
              channelUrl: v.channelUrl,
              likes: v.likes,
              commentsCount: v.commentsCount,
              duration: v.duration,
              actorId,
            },
          };
        });

      if (items.length === 0) {
        warnings.push("apify-youtube returned zero usable items");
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
