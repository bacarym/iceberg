import type { SourceItem } from "@/types";
import type { SourceModule, FetchParams, SourceFetchResult } from "./types";
import { ApifyClient } from "./apify-client";

const DEFAULT_ACTOR_ID =
  process.env.APIFY_PRODUCTHUNT_ACTOR_ID ?? "muhammetakkurtt/product-hunt-scraper";

const APIFY_COMPUTE_COST_USD = 0.25;

interface PHComment {
  author?: string;
  text?: string;
  votes?: number;
  publishedAt?: string;
}

interface PHActorItem {
  url?: string;
  name?: string;
  tagline?: string;
  votesCount?: number;
  commentsCount?: number;
  makerName?: string;
  launchedAt?: string;
  description?: string;
  topComments?: PHComment[];
}

interface ClientLike {
  runActor(
    actorId: string,
    input: unknown,
    opts?: { pollIntervalMs?: number; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<{ items: unknown[]; computeUnits: number }>;
}

export function createApifyProductHuntSource(opts?: {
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
    id: "apify-producthunt",
    displayName: "Product Hunt (via Apify)",

    estimateCost(params: FetchParams): number {
      const units = Math.max(0.03, (params.maxItems / 15) * 0.08);
      return units * APIFY_COMPUTE_COST_USD;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const client = clientFactory();
      const started = Date.now();
      const extra = (params.extraParams ?? {}) as Record<string, unknown>;

      const input = {
        searchQuery: params.query,
        maxItems: params.maxItems,
        includeComments: extra.includeComments ?? true,
        maxComments: extra.maxComments ?? 20,
      };

      const warnings: string[] = [];
      let rawItems: PHActorItem[] = [];
      let computeUnits = 0;

      try {
        const result = await client.runActor(actorId, input, {
          timeoutMs: 3 * 60 * 1000,
          signal: params.signal,
        });
        rawItems = result.items as PHActorItem[];
        computeUnits = result.computeUnits;
      } catch (err) {
        throw new Error(
          `apify-producthunt fetch failed: ${(err as Error).message}`,
        );
      }

      const items: SourceItem[] = rawItems
        .filter((p) => p.url && p.name)
        .slice(0, params.maxItems)
        .map((p) => {
          const commentsText = (p.topComments ?? [])
            .map(
              (c) =>
                `[${c.author ?? "anon"} (${c.votes ?? 0} votes)]: ${c.text ?? ""}`,
            )
            .join("\n");
          const content = [
            p.tagline ? `Tagline: ${p.tagline}` : "",
            p.description ?? "",
            commentsText ? `\nTop comments:\n${commentsText}` : "",
          ]
            .filter(Boolean)
            .join("\n\n");

          return {
            title: p.name as string,
            url: p.url as string,
            content,
            author: p.makerName,
            score: p.votesCount,
            timestamp: p.launchedAt,
            domain: "producthunt.com",
            sourceId: "apify-producthunt",
            meta: {
              tagline: p.tagline,
              commentsCount: p.commentsCount,
              actorId,
            },
          };
        });

      if (items.length === 0) {
        warnings.push("apify-producthunt returned zero usable items");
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
