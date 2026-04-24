import type { SourceItem } from "@/types";
import type { SourceModule, FetchParams, SourceFetchResult } from "./types";

const HN_API_BASE = "https://hn.algolia.com/api/v1";

interface HNHit {
  objectID: string;
  title?: string;
  url?: string | null;
  author?: string;
  points?: number;
  num_comments?: number;
  story_text?: string | null;
  created_at?: string;
  created_at_i?: number;
  _tags?: string[];
}

interface HNResponse {
  hits: HNHit[];
  nbHits?: number;
  query?: string;
}

function toHnUrl(hit: HNHit): string {
  return hit.url ?? `https://news.ycombinator.com/item?id=${hit.objectID}`;
}

function dedupeByObjectID(hits: HNHit[]): HNHit[] {
  const seen = new Set<string>();
  const out: HNHit[] = [];
  for (const h of hits) {
    if (!h.objectID || seen.has(h.objectID)) continue;
    seen.add(h.objectID);
    out.push(h);
  }
  return out;
}

export interface HNAlgoliaOpts {
  fetchImpl?: typeof fetch;
}

export function createHNAlgoliaSource(opts?: HNAlgoliaOpts): SourceModule {
  const fetchImpl = opts?.fetchImpl ?? fetch;

  return {
    id: "hn-algolia",
    displayName: "Hacker News (Algolia search)",

    estimateCost(): number {
      return 0;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const started = Date.now();
      const extra = (params.extraParams ?? {}) as Record<string, unknown>;

      const tags = (extra.tags as string | undefined) ?? "story";
      const numericFilters =
        (extra.numericFilters as string | undefined) ??
        (typeof extra.minCreatedAtI === "number"
          ? `created_at_i>${extra.minCreatedAtI}`
          : undefined);
      const hitsPerPage = Math.min(params.maxItems, 50);

      const url = new URL(`${HN_API_BASE}/search_by_date`);
      url.searchParams.set("query", params.query);
      url.searchParams.set("tags", tags);
      url.searchParams.set("hitsPerPage", String(hitsPerPage));
      if (numericFilters) {
        url.searchParams.set("numericFilters", numericFilters);
      }

      const warnings: string[] = [];
      let raw: HNResponse = { hits: [] };
      try {
        const res = await fetchImpl(url.toString(), { signal: params.signal });
        if (!res.ok) {
          throw new Error(`HN Algolia HTTP ${res.status}`);
        }
        raw = (await res.json()) as HNResponse;
      } catch (err) {
        throw new Error(`hn-algolia fetch failed: ${(err as Error).message}`);
      }

      const hits = dedupeByObjectID(raw.hits ?? [])
        .filter((h) => h.title)
        .slice(0, params.maxItems);

      const items: SourceItem[] = hits.map((h) => ({
        title: h.title as string,
        url: toHnUrl(h),
        content: h.story_text ?? h.title ?? "",
        author: h.author,
        score: h.points,
        timestamp: h.created_at,
        domain: "news.ycombinator.com",
        sourceId: "hn-algolia",
        meta: {
          objectID: h.objectID,
          numComments: h.num_comments,
          tags: h._tags,
        },
      }));

      if (items.length === 0) {
        warnings.push("hn-algolia returned zero usable items");
      }

      return {
        items,
        costUsd: 0,
        durationMs: Date.now() - started,
        warnings,
      };
    },
  };
}
