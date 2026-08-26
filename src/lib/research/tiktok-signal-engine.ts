import type {
  TikTokEvidenceLevel,
  TikTokIntentLane,
  TikTokSignalFacts,
} from "@/types";

export type TikTokCollectionPass = "recent" | "durable";

export interface TikTokVideo {
  id: string;
  url: string;
  text: string;
  authorId: string;
  authorName: string;
  createdAt?: string;
  views: number;
  likes: number;
  shares: number;
  saves: number;
  commentsCount: number;
  hashtags: string[];
  isAd: boolean;
  queryLanes: TikTokIntentLane[];
  passes: TikTokCollectionPass[];
  commentsDatasetUrl?: string;
  creatorMedianViews?: number;
}

export interface TikTokComment {
  text: string;
  videoUrl: string;
  author?: string;
  likes: number;
  replies: number;
  createdAt?: string;
}

export interface TikTokSignalInput {
  videos: TikTokVideo[];
  comments: TikTokComment[];
  partial: boolean;
  now?: Date;
}

type LikeToViewBand =
  | "very-strong"
  | "strong"
  | "solid"
  | "weak-moderate"
  | "likely-amplified"
  | "unknown";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stringValue(value: unknown, maxLength = 4000): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
  if (!clean) return undefined;
  return clean.slice(0, maxLength);
}

function numberValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function readAuthorMeta(
  record: Record<string, unknown>,
): Record<string, unknown> {
  return isRecord(record.authorMeta) ? record.authorMeta : {};
}

function isTikTokUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      (url.hostname === "tiktok.com" || url.hostname.endsWith(".tiktok.com"))
    );
  } catch {
    return false;
  }
}

function readHashtags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return unique(
    value
      .map((entry) =>
        typeof entry === "string"
          ? stringValue(entry, 100)
          : isRecord(entry)
            ? stringValue(entry.name, 100)
            : undefined,
      )
      .filter((entry): entry is string => Boolean(entry)),
  ).slice(0, 30);
}

function unixSecondsToIso(value: unknown): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const date = new Date(value * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

function validIsoTimestamp(value: unknown): string | undefined {
  const timestamp = stringValue(value, 100);
  return timestamp && Number.isFinite(Date.parse(timestamp))
    ? timestamp
    : undefined;
}

export function normalizeTikTokVideo(value: unknown): TikTokVideo | null {
  if (!isRecord(value) || typeof value.errorCode === "string") return null;

  const authorMeta = readAuthorMeta(value);
  const privateAccount =
    authorMeta.privateAccount ?? value["authorMeta.privateAccount"];
  if (privateAccount === true) return null;

  const id = stringValue(value.id, 100);
  const url = stringValue(value.webVideoUrl, 1000);
  const authorId = stringValue(
    authorMeta.id ?? value["authorMeta.id"],
    150,
  );
  const authorName = stringValue(
    authorMeta.name ?? value["authorMeta.name"],
    150,
  );
  if (!id || !url || !isTikTokUrl(url) || !authorId || !authorName) return null;

  const commentsDatasetUrl = stringValue(value.commentsDatasetURL, 1500);
  const createdAt =
    validIsoTimestamp(value.createTimeISO) ??
    unixSecondsToIso(value.createTime);

  return {
    id,
    url,
    text: stringValue(value.text, 4000) ?? "",
    authorId,
    authorName,
    createdAt,
    views: numberValue(value.playCount),
    likes: numberValue(value.diggCount),
    shares: numberValue(value.shareCount),
    saves: numberValue(value.collectCount),
    commentsCount: numberValue(value.commentCount),
    hashtags: readHashtags(value.hashtags),
    isAd: value.isAd === true,
    queryLanes: [],
    passes: [],
    ...(commentsDatasetUrl ? { commentsDatasetUrl } : {}),
  };
}

export function normalizeTikTokComment(
  value: unknown,
  fallbackVideoUrl?: string,
): TikTokComment | null {
  if (!isRecord(value)) return null;
  const text = stringValue(value.text, 1000);
  const videoUrl =
    stringValue(value.videoWebUrl, 1000) ??
    stringValue(value.submittedVideoUrl, 1000) ??
    fallbackVideoUrl;
  if (!text || !videoUrl || !isTikTokUrl(videoUrl)) return null;

  const author = stringValue(value.uniqueId, 150);
  const createdAt = stringValue(value.createTimeISO, 100);
  return {
    text,
    videoUrl,
    likes: numberValue(value.diggCount),
    replies: numberValue(value.replyCommentTotal),
    ...(author ? { author } : {}),
    ...(createdAt ? { createdAt } : {}),
  };
}

export function dedupeTikTokVideos(videos: TikTokVideo[]): TikTokVideo[] {
  const byId = new Map<string, TikTokVideo>();
  for (const video of videos) {
    const existing = byId.get(video.id);
    if (!existing) {
      byId.set(video.id, {
        ...video,
        queryLanes: unique(video.queryLanes),
        passes: unique(video.passes),
      });
      continue;
    }
    const preferred = video.views > existing.views ? video : existing;
    byId.set(video.id, {
      ...preferred,
      queryLanes: unique([...existing.queryLanes, ...video.queryLanes]),
      passes: unique([...existing.passes, ...video.passes]),
      commentsDatasetUrl:
        preferred.commentsDatasetUrl ??
        existing.commentsDatasetUrl ??
        video.commentsDatasetUrl,
      creatorMedianViews:
        preferred.creatorMedianViews ??
        existing.creatorMedianViews ??
        video.creatorMedianViews,
    });
  }
  return [...byId.values()];
}

export function median(values: number[]): number | null {
  const valid = values.filter(
    (value) => Number.isFinite(value) && value >= 0,
  );
  if (valid.length < 6) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

export function likeToViewBand(
  likes: number,
  views: number,
): LikeToViewBand {
  if (!Number.isFinite(likes) || !Number.isFinite(views) || views <= 0) {
    return "unknown";
  }
  const ratio = Math.max(0, likes) / views;
  if (ratio >= 0.1) return "very-strong";
  if (ratio >= 0.05) return "strong";
  if (ratio >= 0.03) return "solid";
  if (ratio >= 0.003) return "weak-moderate";
  return "likely-amplified";
}

function ageDays(video: TikTokVideo, now: Date): number | null {
  if (!video.createdAt) return null;
  const timestamp = Date.parse(video.createdAt);
  if (!Number.isFinite(timestamp) || timestamp > now.getTime()) return null;
  return (now.getTime() - timestamp) / 86_400_000;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function scoreTikTokVideo(video: TikTokVideo, now = new Date()): number {
  const age = ageDays(video, now);
  const freshnessScore = age === null ? 0 : clamp(1 - age / 180);
  const likeRate = video.views > 0 ? video.likes / video.views : 0;
  const likeRateScore = clamp(likeRate / 0.1);
  const shareSaveRate =
    video.views > 0 ? (video.shares + video.saves) / video.views : 0;
  const shareSaveScore = clamp(shareSaveRate / 0.02);
  const queryCoverageScore = clamp(video.queryLanes.length / 5);
  const creatorOutlierScore =
    video.creatorMedianViews && video.creatorMedianViews > 0
      ? clamp(video.views / video.creatorMedianViews / 3)
      : 0;
  const promotionalPenalty =
    video.isAd || /(?:^|\s)#(?:ad|sponsored)\b/i.test(video.text) ? 0.35 : 0;

  return (
    freshnessScore * 0.25 +
    likeRateScore * 0.2 +
    shareSaveScore * 0.2 +
    queryCoverageScore * 0.15 +
    creatorOutlierScore * 0.2 -
    promotionalPenalty
  );
}

function evidenceLevel(videos: TikTokVideo[], now: Date): TikTokEvidenceLevel {
  const creators = new Set(videos.map((video) => video.authorId));
  const nativeViewCount = videos.filter((video) => video.views > 0).length;
  if (videos.length < 3 || creators.size < 3 || nativeViewCount === 0) {
    return "insufficient";
  }

  const recent = videos.filter((video) => video.passes.includes("recent"));
  const durableHighPerformers = videos.filter(
    (video) => {
      const age = ageDays(video, now);
      return (
      video.passes.includes("durable") &&
      age !== null &&
      age > 30 &&
      age <= 183 &&
      video.views >= 10_000 &&
      video.views > 0 &&
      video.likes / video.views >= 0.05
      );
    },
  );
  const recentAtBaselineAndSolid = recent.filter(
    (video) => {
      const age = ageDays(video, now);
      return (
      age !== null &&
      age <= 30 &&
      video.creatorMedianViews !== undefined &&
      video.views >= video.creatorMedianViews &&
      video.views > 0 &&
      video.likes / video.views >= 0.03
      );
    },
  );
  if (
    new Set(durableHighPerformers.map((video) => video.authorId)).size >= 3 &&
    recentAtBaselineAndSolid.length === 0
  ) {
    return "declining";
  }

  const hasRecentAndDurable =
    videos.some((video) => video.passes.includes("recent")) &&
    videos.some((video) => video.passes.includes("durable"));
  if (
    creators.size >= 5 &&
    videos.length >= 6 &&
    hasRecentAndDurable &&
    new Set(recentAtBaselineAndSolid.map((video) => video.authorId)).size >= 3
  ) {
    return "established";
  }

  const emergingVideos = recent.filter((video) => {
    const age = ageDays(video, now);
    const likeRate = video.views > 0 ? video.likes / video.views : 0;
    const baselinePasses =
      video.creatorMedianViews === undefined ||
      video.views >= video.creatorMedianViews * 3;
    return (
      age !== null &&
      age <= 30 &&
      video.views >= 10_000 &&
      likeRate >= 0.05 &&
      baselinePasses
    );
  });
  if (new Set(emergingVideos.map((video) => video.authorId)).size >= 2) {
    return "emerging";
  }

  return "insufficient";
}

export function buildTikTokSignalFacts(
  input: TikTokSignalInput,
): TikTokSignalFacts {
  const now = input.now ?? new Date();
  const videos = dedupeTikTokVideos(input.videos);
  const independentCreators = new Set(
    videos.map((video) => video.authorId),
  ).size;
  const strongestVideoUrls = [...videos]
    .sort((left, right) => scoreTikTokVideo(right, now) - scoreTikTokVideo(left, now))
    .slice(0, 5)
    .map((video) => video.url);
  const validViewVideos = videos.filter((video) => video.views > 0);
  const strongLikeRateCount = validViewVideos.filter(
    (video) => video.likes / video.views >= 0.05,
  ).length;

  return {
    nativeMetricsAvailable: validViewVideos.length > 0,
    partial: input.partial,
    videosObserved: videos.length,
    independentCreators,
    commentsObserved: input.comments.length,
    observed: [
      `${videos.length} TikTok videos across ${independentCreators} independent creators.`,
      `${strongLikeRateCount} videos reached at least a 5% likes-to-views ratio.`,
      `${input.comments.length} comments were available for interpretation.`,
    ],
    strongestVideoUrls,
    evidenceLevel: evidenceLevel(videos, now),
  };
}
