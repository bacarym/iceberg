import type { SourceItem } from "@/types";
import type { SourceModule } from "./types";
import { ApifyClient, ApifyRequestError } from "./apify-client";
import type { ApifyRunOpts, ApifyRunResult } from "./apify-client";

const DEFAULT_ACTOR_ID = "apify/facebook-ads-scraper";
const MAX_ITEMS = 50;
// Conservative undiscounted rate from the official actor pricing, 2026-09-27.
const COST_PER_AD_USD = 0.0058;

interface ClientLike {
  runActor(actorId: string, input: unknown, opts?: ApifyRunOpts): Promise<ApifyRunResult>;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function body(value: unknown): string | undefined {
  return text(value) ?? text(record(value)?.text);
}

function numericId(value: unknown): string | undefined {
  const id = typeof value === "number" && Number.isSafeInteger(value) ? String(value) : text(value);
  return id && /^[1-9]\d*$/.test(id) ? id : undefined;
}

function itemLimit(maxItems: number): number {
  return Number.isFinite(maxItems) ? Math.min(MAX_ITEMS, Math.max(0, Math.floor(maxItems))) : 0;
}

function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Meta Ads request aborted", "AbortError");
}

function destination(value: unknown): string | undefined {
  const candidate = text(value);
  if (!candidate) return;
  try {
    const url = new URL(candidate);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return candidate;
  } catch { /* Missing or malformed destinations remain unknown. */ }
}

function sourceDate(formatted: unknown, epoch: unknown): string | undefined {
  const formattedText = text(formatted);
  if (formattedText && Number.isFinite(Date.parse(formattedText))) return formattedText;
  const epochValue = typeof epoch === "number" ? epoch : typeof epoch === "string" && /^\d+(?:\.\d+)?$/.test(epoch) ? Number(epoch) : NaN;
  if (!Number.isFinite(epochValue) || epochValue < 0) return;
  const date = new Date(epochValue < 1e12 ? epochValue * 1_000 : epochValue);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

function matchesQuery(item: SourceItem, phrase: string, exactPhrase: boolean): boolean {
  const normalize = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const snapshot = record(record(item.meta?.raw)?.snapshot) ?? {};
  const cards = (Array.isArray(snapshot.cards) ? snapshot.cards : []).map(record);
  // Meta can return unrelated recommendations. Search visible ad fields only:
  // inputUrl repeats our query even when the ad itself has no matching evidence.
  const visible = normalize([
    item.title, item.author, body(snapshot.body), text(snapshot.caption),
    ...(item.meta?.landingUrls as string[] ?? []),
    ...cards.flatMap(card => [text(card?.title), body(card?.body), text(card?.caption)]),
  ].filter(Boolean).join(" "));
  const query = normalize(phrase);
  const terms = exactPhrase ? [query] : query.split(/\s+/).filter(term => /[\p{L}\p{N}]{2}/u.test(term));
  return !terms.length || terms.some(term => visible.includes(term));
}

function normalizeAd(value: unknown, country: string, actorId: string): SourceItem | undefined {
  const raw = record(value);
  if (!raw) return;
  const adId = numericId(raw.adArchiveID) ?? numericId(raw.adArchiveId);
  if (!adId) return;
  const snapshot = record(raw.snapshot) ?? {};
  const cards = (Array.isArray(snapshot.cards) ? snapshot.cards : []).map(record).filter((card) => card !== undefined);
  const adTitle = text(snapshot.title) ?? cards.map((card) => text(card.title)).find(Boolean);
  const adBody = body(snapshot.body);
  const cardCopy = cards.map((card) => [text(card.title), body(card.body)].filter(Boolean).join("\n")).filter(Boolean);
  // Display captions can be bare domains; only linkUrl is destination evidence.
  const landingUrls = [...new Set([destination(snapshot.linkUrl), ...cards.map((card) => destination(card.linkUrl))].filter((url) => url !== undefined))];
  if (!adTitle && !adBody && !cardCopy.length && !landingUrls.length) return;

  const pageName = text(raw.pageName) ?? text(snapshot.pageName);
  const pageId = numericId(raw.pageID) ?? numericId(raw.pageId);
  const isActive = typeof raw.isActive === "boolean" ? raw.isActive : undefined;
  const status = text(raw.status) ?? (isActive === true ? "active" : isActive === false ? "inactive" : "unknown");
  const startedAt = sourceDate(raw.startDateFormatted, raw.startDate);
  const endedAt = sourceDate(raw.endDateFormatted, raw.endDate);

  return {
    title: adTitle ?? `${pageName ?? "Meta"} — ad ${adId}`,
    url: `https://www.facebook.com/ads/library/?id=${adId}`,
    content: [
      "Meta Ads Library advertisement. Advertiser claims are ad copy, not verified sales, profit, CTR or spend.",
      pageName ? `Advertiser: ${pageName}` : undefined,
      `Status: ${status}`,
      isActive !== undefined ? `Reported active flag: ${isActive}` : undefined,
      startedAt ? `Started: ${startedAt}` : undefined,
      endedAt ? `Ended: ${endedAt}` : undefined,
      adTitle, adBody,
      cardCopy.length ? `Carousel copy:\n${cardCopy.join("\n\n")}` : undefined,
      landingUrls.length ? `Destination URLs:\n${landingUrls.join("\n")}` : undefined,
    ].filter(Boolean).join("\n\n"),
    author: pageName,
    timestamp: startedAt,
    domain: "facebook.com",
    sourceId: "apify-meta-ads",
    meta: {
      evidenceType: "advertisement", adId, pageId, pageName, country, actorId,
      status, isActive, startedAt, endedAt,
      landingUrl: landingUrls[0], landingUrls,
      raw,
    },
  };
}

export function createApifyMetaAdsSource(opts?: { actorId?: string; client?: ClientLike }): SourceModule {
  const actorId = opts?.actorId ?? (process.env.APIFY_META_ADS_ACTOR_ID?.trim() || DEFAULT_ACTOR_ID);

  return {
    id: "apify-meta-ads",
    displayName: "Meta Ads (via Apify)",
    estimateCost: (params) => itemLimit(params.maxItems) * COST_PER_AD_USD,

    async fetch(params) {
      const started = Date.now();
      const warnings: string[] = [];
      checkAbort(params.signal);
      const countryInput = params.extraParams?.country ?? "US";
      if (typeof countryInput !== "string" || !/^[a-z]{2}$/i.test(countryInput.trim())) {
        throw new Error("Meta Ads country must be a two-letter ISO country code");
      }
      const country = countryInput.trim().toUpperCase();
      const limit = itemLimit(params.maxItems);
      if (!limit) {
        return { items: [], costUsd: 0, durationMs: Date.now() - started, warnings: ["Meta Ads item limit is empty or invalid; no actor run was started"] };
      }
      if (params.maxItems > MAX_ITEMS) warnings.push(`Meta Ads item limit reduced to ${MAX_ITEMS}`);

      const searchUrl = new URL("https://www.facebook.com/ads/library/");
      const query = params.query.trim();
      const phrase = query.replace(/^"|"$/g, "");
      const exactPhrase = params.extraParams?.exactPhrase === true || /^".+"$/.test(query) ||
        /^(?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}\/?$/i.test(phrase);
      searchUrl.searchParams.set("country", country);
      searchUrl.searchParams.set("q", exactPhrase ? `"${phrase}"` : query);
      searchUrl.searchParams.set("search_type", exactPhrase ? "keyword_exact_phrase" : "keyword_unordered");
      searchUrl.searchParams.set("active_status", "active");
      searchUrl.searchParams.set("ad_type", "all");
      searchUrl.searchParams.set("media_type", "all");
      const input = {
        startUrls: [{ url: searchUrl.toString() }],
        resultsLimit: limit,
        isDetailsPerAd: false,
        activeStatus: "active",
        enrichWithEcommerceData: false,
      };

      const client = opts?.client ?? ApifyClient.fromEnv();
      let result: ApifyRunResult;
      try {
        result = await client.runActor(actorId, input, {
          signal: params.signal,
          timeoutMs: 180_000,
          maxTotalChargeUsd: 0.5,
          confirmFinalUsage: true,
        });
      } catch (error) {
        checkAbort(params.signal);
        if (error instanceof ApifyRequestError) throw error;
        throw new Error("apify-meta-ads fetch failed");
      }
      checkAbort(params.signal);
      if (result.status !== "SUCCEEDED") {
        const status = ["FAILED", "ABORTED", "TIMED-OUT"].includes(result.status) ? result.status : "invalid response";
        throw new ApifyRequestError(`apify-meta-ads run status: ${status}`, { stage: "status", runId: result.runId });
      }

      const rawItems: unknown[] = Array.isArray(result.items) ? result.items : [];
      if (!Array.isArray(result.items)) warnings.push("Meta Ads returned a malformed dataset");
      const items: SourceItem[] = [];
      const seen = new Set<string>();
      let malformed = 0;
      let unrelated = 0;
      for (const raw of rawItems) {
        const item = normalizeAd(raw, country, actorId);
        if (!item) { malformed++; continue; }
        if (!matchesQuery(item, phrase, exactPhrase)) { unrelated++; continue; }
        const adId = item.meta!.adId as string;
        if (seen.has(adId)) continue;
        seen.add(adId);
        if (items.length < limit) items.push(item);
      }
      if (malformed) warnings.push(`Meta Ads skipped ${malformed} malformed or unusable ad records`);
      if (unrelated) warnings.push(`Meta Ads excluded ${unrelated} unrelated recommendations without a visible query match; this bounded search may miss relevant ads`);
      if (items.length >= limit) warnings.push(`Meta Ads collection limited to ${limit} ads; additional matches may exist`);
      if (!items.length) warnings.push("Meta Ads returned zero usable items");
      const chargedUsage = result.usageTotalUsd;
      const hasChargedUsage = typeof chargedUsage === "number" && Number.isFinite(chargedUsage) && chargedUsage >= 0;
      if (!hasChargedUsage) warnings.push("Meta Ads cost is estimated from returned records; actual charged usage was unavailable");
      return {
        items,
        costUsd: hasChargedUsage ? chargedUsage : rawItems.length * COST_PER_AD_USD,
        durationMs: Date.now() - started,
        warnings,
      };
    },
  };
}
