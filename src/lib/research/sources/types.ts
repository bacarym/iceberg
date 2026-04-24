import type { SourceId, SourceItem } from "@/types";

export interface FetchParams {
  query: string;
  maxItems: number;
  extraParams?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface SourceFetchResult {
  items: SourceItem[];
  costUsd: number;
  durationMs: number;
  warnings: string[];
}

export interface SourceModule {
  id: SourceId;
  displayName: string;
  fetch(params: FetchParams): Promise<SourceFetchResult>;
  estimateCost(params: FetchParams): number;
}
