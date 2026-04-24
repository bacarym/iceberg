import type { SourceItem } from "@/types";
import type { SourceModule, FetchParams, SourceFetchResult } from "./types";

const TAVILY_COST_PER_CALL_USD = 0.005;

interface TavilyResponse {
  answer?: string;
  results?: Array<{
    title: string;
    url: string;
    content: string;
    score?: number;
    published_date?: string;
  }>;
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}

export function createTavilySource(): SourceModule {
  return {
    id: "tavily",
    displayName: "Tavily (generic web)",

    estimateCost(): number {
      return TAVILY_COST_PER_CALL_USD;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const key = process.env.TAVILY_API_KEY;
      if (!key) throw new Error("TAVILY_API_KEY not set in env");

      const started = Date.now();
      const extra = (params.extraParams ?? {}) as Record<string, unknown>;

      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: key,
          query: params.query,
          search_depth: extra.searchDepth ?? "advanced",
          max_results: params.maxItems,
          include_answer: true,
        }),
        signal: params.signal,
      });
      if (!res.ok) {
        throw new Error(`Tavily call failed (${res.status}): ${await res.text()}`);
      }
      const data = (await res.json()) as TavilyResponse;

      const items: SourceItem[] = (data.results ?? []).map((r) => ({
        title: r.title,
        url: r.url,
        content: r.content,
        score: r.score,
        timestamp: r.published_date,
        domain: extractDomain(r.url),
        sourceId: "tavily",
        meta: { tavilyAnswer: data.answer },
      }));

      return {
        items,
        costUsd: TAVILY_COST_PER_CALL_USD,
        durationMs: Date.now() - started,
        warnings: items.length === 0 ? ["Tavily returned 0 results"] : [],
      };
    },
  };
}
