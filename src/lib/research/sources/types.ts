import type {
  SourceId,
  SourceItem,
  TikTokQueryPlan,
  TikTokSignalFacts,
} from "@/types";

export interface FetchParams {
  query: string;
  maxItems: number;
  extraParams?: Record<string, unknown>;
  tiktokQueryPlan?: TikTokQueryPlan;
  signal?: AbortSignal;
}

export interface SourceFetchResult {
  items: SourceItem[];
  costUsd: number;
  durationMs: number;
  warnings: string[];
  tiktokSignalFacts?: TikTokSignalFacts;
}

export interface SourceModule {
  id: SourceId;
  displayName: string;
  fetch(params: FetchParams): Promise<SourceFetchResult>;
  estimateCost(params: FetchParams): number;
}
