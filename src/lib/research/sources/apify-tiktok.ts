import type { SourceItem, TikTokIntentLane, TikTokQueryPlan } from "@/types";
import {
  buildTikTokSignalFacts,
  dedupeTikTokVideos,
  median,
  normalizeTikTokComment,
  normalizeTikTokVideo,
  scoreTikTokVideo,
  type TikTokCollectionPass,
  type TikTokComment,
  type TikTokVideo,
} from "../tiktok-signal-engine";
import { isValidTikTokQueryPlan } from "../tiktok-query-plan";
import { ApifyClient, type ApifyRunOpts, type ApifyRunResult } from "./apify-client";
import type { FetchParams, SourceFetchResult, SourceModule } from "./types";

const DEFAULT_ACTOR_ID = "clockworks/tiktok-scraper";
const DEFAULT_ACTOR_BUILD = "0.0.596";
const PASS_BUDGETS = {
  recent: 1.5,
  durable: 1.5,
  comments: 1.25,
  profiles: 0.75,
} as const;
const TOTAL_BUDGET_USD = 5;

export class ApifyTikTokSourceError extends Error {
  constructor(
    message: string,
    readonly costUsd: number,
    readonly warnings: string[],
  ) {
    super(message);
    this.name = "ApifyTikTokSourceError";
  }
}

interface ClientLike {
  runActor<T = unknown>(
    actorId: string,
    input: unknown,
    opts?: ApifyRunOpts,
  ): Promise<ApifyRunResult<T>>;
  fetchDatasetItems<T = unknown>(
    datasetUrl: string,
    opts: { limit: number; signal?: AbortSignal },
  ): Promise<T[]>;
}

function rawQueryText(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const record = value as Record<string, unknown>;
  for (const candidate of [
    record.searchQuery,
    record.input,
    record.query,
    record.searchQueryText,
  ]) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return undefined;
}

function matchingLanes(
  rawItem: unknown,
  plan: TikTokQueryPlan,
): TikTokIntentLane[] {
  const rawQuery = rawQueryText(rawItem)?.toLocaleLowerCase();
  if (!rawQuery) return [];
  return plan.queries
    .filter((query) => {
      const text = query.text.toLocaleLowerCase();
      return rawQuery === text || rawQuery.includes(text) || text.includes(rawQuery);
    })
    .map((query) => query.lane);
}

function discoveryInput(
  plan: TikTokQueryPlan,
  pass: "recent" | "durable",
): Record<string, unknown> {
  const settings =
    pass === "recent" ? plan.queries[0].recent : plan.queries[0].durable;
  return {
    searchQueries: plan.queries.map((query) => query.text),
    searchSection: "/video",
    resultsPerPage: 10,
    videoSearchSorting: settings.sort,
    videoSearchDateFilter: settings.window,
    scrapeRelatedSearchWords: true,
    shouldDownloadVideos: false,
    shouldDownloadCovers: false,
    shouldDownloadSlideshowImages: false,
    shouldDownloadAvatars: false,
    shouldDownloadMusicCovers: false,
    downloadSubtitlesOptions: "NEVER_DOWNLOAD_SUBTITLES",
    aiVideoDescription: false,
    aiVideoSummary: false,
    commentsPerPost: 0,
    proxyCountryCode: "None",
  };
}

function normalizeDiscoveryItems(
  rawItems: unknown[],
  plan: TikTokQueryPlan,
  pass: TikTokCollectionPass,
): { videos: TikTokVideo[]; invalidCount: number } {
  const videos: TikTokVideo[] = [];
  let invalidCount = 0;
  for (const rawItem of rawItems) {
    const video = normalizeTikTokVideo(rawItem);
    if (!video) {
      invalidCount += 1;
      continue;
    }
    videos.push({
      ...video,
      queryLanes: matchingLanes(rawItem, plan),
      passes: [pass],
    });
  }
  return { videos, invalidCount };
}

function commentsDatasetEntries(
  value: unknown,
): Array<{ url: string; videoUrl: string }> {
  if (typeof value !== "object" || value === null) return [];
  const record = value as Record<string, unknown>;
  if (
    typeof record.commentsDatasetURL !== "string" ||
    typeof record.webVideoUrl !== "string"
  ) {
    return [];
  }
  return [{ url: record.commentsDatasetURL, videoUrl: record.webVideoUrl }];
}

function toSourceItem(
  video: TikTokVideo,
  comments: TikTokComment[],
): SourceItem {
  const matchingComments = comments
    .filter((comment) => comment.videoUrl === video.url)
    .slice(0, 20);
  const commentText = matchingComments
    .map(
      (comment) =>
        `[${comment.author ?? "anonymous"} (${comment.likes} likes)]: ${comment.text}`,
    )
    .join("\n");
  const content = [
    video.text,
    `Views: ${video.views}; likes: ${video.likes}; comments: ${video.commentsCount}; shares: ${video.shares}; saves: ${video.saves}.`,
    commentText ? `Top comments:\n${commentText}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 12_000);

  return {
    title: video.text
      ? `TikTok by @${video.authorName}: ${video.text.slice(0, 100)}`
      : `TikTok video by @${video.authorName}`,
    url: video.url,
    content,
    author: video.authorName,
    score: video.views,
    timestamp: video.createdAt,
    domain: "tiktok.com",
    sourceId: "apify-tiktok",
    meta: {
      videoId: video.id,
      authorId: video.authorId,
      views: video.views,
      likes: video.likes,
      shares: video.shares,
      saves: video.saves,
      commentsCount: video.commentsCount,
      creatorMedianViews: video.creatorMedianViews,
      queryLanes: video.queryLanes,
      passes: video.passes,
      isAd: video.isAd,
      hashtags: video.hashtags,
    },
  };
}

export function createApifyTikTokSource(opts?: {
  actorId?: string;
  actorBuild?: string;
  client?: ClientLike;
}): SourceModule {
  const actorId =
    opts?.actorId ?? process.env.APIFY_TIKTOK_ACTOR_ID ?? DEFAULT_ACTOR_ID;
  const actorBuild =
    opts?.actorBuild ??
    process.env.APIFY_TIKTOK_ACTOR_BUILD ??
    DEFAULT_ACTOR_BUILD;
  const clientFactory = (): ClientLike => opts?.client ?? ApifyClient.fromEnv();

  return {
    id: "apify-tiktok",
    displayName: "TikTok (via Apify)",

    estimateCost(): number {
      return TOTAL_BUDGET_USD;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const plan = params.tiktokQueryPlan;
      if (!isValidTikTokQueryPlan(plan)) {
        throw new Error("apify-tiktok requires a complete five-query plan");
      }
      const client = clientFactory();
      const started = Date.now();
      const warnings: string[] = [];
      let costUsd = 0;
      let discoveryFailures = 0;
      const discovered: TikTokVideo[] = [];
      const assertActive = (): void => {
        if (params.signal?.aborted) {
          throw new ApifyTikTokSourceError(
            "apify-tiktok fetch aborted",
            costUsd,
            [...warnings],
          );
        }
      };

      const runPass = async (
        input: Record<string, unknown>,
        budget: number,
      ): Promise<ApifyRunResult<unknown>> => {
        try {
          const result = await client.runActor(actorId, input, {
            build: actorBuild,
            maxTotalChargeUsd: budget,
            timeoutMs: 5 * 60 * 1000,
            signal: params.signal,
          });
          costUsd += result.usageTotalUsd ?? budget;
          return result;
        } catch (error) {
          costUsd += budget;
          throw new ApifyTikTokSourceError(
            (error as Error).message,
            costUsd,
            [...warnings],
          );
        }
      };

      for (const pass of ["recent", "durable"] as const) {
        assertActive();
        try {
          const result = await runPass(
            discoveryInput(plan, pass),
            PASS_BUDGETS[pass],
          );
          const normalized = normalizeDiscoveryItems(result.items, plan, pass);
          discovered.push(...normalized.videos);
          if (normalized.invalidCount > 0) {
            warnings.push(
              `TikTok ${pass} discovery skipped ${normalized.invalidCount} malformed or private items`,
            );
          }
        } catch (error) {
          if (params.signal?.aborted) throw error;
          discoveryFailures += 1;
          warnings.push(
            `TikTok ${pass} discovery failed: ${(error as Error).message}`,
          );
        }
      }

      let videos = dedupeTikTokVideos(discovered);
      if (videos.length === 0) {
        throw new ApifyTikTokSourceError(
          "apify-tiktok returned no usable videos",
          costUsd,
          warnings,
        );
      }
      const ranked = [...videos].sort(
        (left, right) => scoreTikTokVideo(right) - scoreTikTokVideo(left),
      );
      const candidates = ranked.slice(0, 5);
      const comments: TikTokComment[] = [];
      let enrichmentPartial = discoveryFailures > 0;

      assertActive();
      try {
        const commentResult = await runPass(
          {
            postURLs: candidates.map((video) => video.url),
            resultsPerPage: 1,
            commentsPerPost: 20,
            topLevelCommentsPerPost: 20,
            maxRepliesPerComment: 0,
            shouldDownloadVideos: false,
            shouldDownloadCovers: false,
            proxyCountryCode: "None",
          },
          PASS_BUDGETS.comments,
        );
        const datasets = commentResult.items.flatMap(commentsDatasetEntries);
        let remaining = 100;
        for (const dataset of datasets) {
          assertActive();
          if (remaining <= 0) break;
          try {
            const rows = await client.fetchDatasetItems(dataset.url, {
              limit: Math.min(20, remaining),
              signal: params.signal,
            });
            remaining -= rows.length;
            comments.push(
              ...rows
                .map((row) => normalizeTikTokComment(row, dataset.videoUrl))
                .filter((comment): comment is TikTokComment => Boolean(comment)),
            );
          } catch (error) {
            if (params.signal?.aborted) throw error;
            enrichmentPartial = true;
            warnings.push(
              `TikTok comments dataset failed: ${(error as Error).message}`,
            );
          }
        }
      } catch (error) {
        if (params.signal?.aborted) throw error;
        enrichmentPartial = true;
        warnings.push(`TikTok comment enrichment failed: ${(error as Error).message}`);
      }

      assertActive();
      try {
        const creators = [...new Set(candidates.map((video) => video.authorName))].slice(
          0,
          3,
        );
        const profileResult = await runPass(
          {
            profiles: creators,
            profileScrapeSections: ["videos"],
            profileSorting: "latest",
            excludePinnedPosts: true,
            resultsPerPage: 6,
            shouldDownloadVideos: false,
            shouldDownloadCovers: false,
            proxyCountryCode: "None",
          },
          PASS_BUDGETS.profiles,
        );
        const profileVideos = profileResult.items
          .map(normalizeTikTokVideo)
          .filter((video): video is TikTokVideo => Boolean(video));
        const baselines = new Map<string, number>();
        for (const creatorId of new Set(
          profileVideos.map((video) => video.authorId),
        )) {
          const creatorMedian = median(
            profileVideos
              .filter((video) => video.authorId === creatorId)
              .map((video) => video.views),
          );
          if (creatorMedian !== null) baselines.set(creatorId, creatorMedian);
        }
        videos = videos.map((video) => {
          const creatorMedianViews = baselines.get(video.authorId);
          return creatorMedianViews === undefined
            ? video
            : { ...video, creatorMedianViews };
        });
      } catch (error) {
        if (params.signal?.aborted) throw error;
        enrichmentPartial = true;
        warnings.push(`TikTok creator baseline failed: ${(error as Error).message}`);
      }

      const finalRanked = [...videos].sort(
        (left, right) => scoreTikTokVideo(right) - scoreTikTokVideo(left),
      );
      const items = finalRanked
        .slice(0, params.maxItems)
        .map((video) => toSourceItem(video, comments));
      const tiktokSignalFacts = buildTikTokSignalFacts({
        videos,
        comments,
        partial: enrichmentPartial,
      });
      assertActive();

      return {
        items,
        costUsd,
        durationMs: Date.now() - started,
        warnings,
        tiktokSignalFacts,
      };
    },
  };
}
