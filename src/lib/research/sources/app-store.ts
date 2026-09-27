import type { SourceItem } from "@/types";
import type { SourceModule } from "./types";

const REQUEST_TIMEOUT_MS = 8_000;
const MAX_ITEMS = 50;
const MAX_REVIEW_APPS = 3;

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function label(value: unknown): string | undefined {
  return text(record(value)?.label);
}

function numericId(value: unknown): string | undefined {
  const id = typeof value === "number" && Number.isSafeInteger(value)
    ? String(value)
    : text(value);
  return id && /^[1-9]\d*$/.test(id) ? id : undefined;
}

function nonNegativeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value : undefined;
}

function date(value: unknown): string | undefined {
  const valueText = text(value);
  return valueText && Number.isFinite(Date.parse(valueText)) ? valueText : undefined;
}

function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("App Store request aborted", "AbortError");
}

function appUrl(value: unknown, appId: string, country: string): string {
  const candidate = text(value);
  if (candidate) {
    try {
      const url = new URL(candidate);
      if (
        url.protocol === "https:" && !url.username && !url.password &&
        ["apps.apple.com", "itunes.apple.com"].includes(url.hostname) &&
        new RegExp(`/id${appId}(?:/|$)`).test(url.pathname)
      ) return candidate;
    } catch { /* Use the known App Store route below. */ }
  }
  return `https://apps.apple.com/${country.toLowerCase()}/app/id${appId}`;
}

function normalizeApp(value: unknown, country: string): SourceItem | undefined {
  const raw = record(value);
  const appId = numericId(raw?.trackId);
  const title = text(raw?.trackName);
  if (!raw || !appId || !title) return;

  const description = text(raw.description);
  const price = nonNegativeNumber(raw.price);
  const currency = text(raw.currency);
  const formattedPrice = text(raw.formattedPrice);
  const rating = nonNegativeNumber(raw.averageUserRating);
  const averageUserRating = rating !== undefined && rating <= 5 ? rating : undefined;
  const count = nonNegativeNumber(raw.userRatingCount);
  const userRatingCount = count !== undefined && Number.isInteger(count) ? count : undefined;
  const releaseDate = date(raw.releaseDate);
  const currentVersionReleaseDate = date(raw.currentVersionReleaseDate);

  return {
    title,
    url: appUrl(raw.trackViewUrl, appId, country),
    content: [
      `App Store listing for ${title} (app ID ${appId}, ${country}). Developer description and store metadata; not a customer review.`,
      description,
      price !== undefined ? `Price: ${price}${currency ? ` ${currency}` : ""}${formattedPrice ? ` (${formattedPrice})` : ""}` : formattedPrice ? `Displayed price: ${formattedPrice}` : undefined,
      averageUserRating !== undefined ? `Average rating: ${averageUserRating}/5` : undefined,
      userRatingCount !== undefined ? `Rating count: ${userRatingCount}` : undefined,
      releaseDate ? `Released: ${releaseDate}` : undefined,
      currentVersionReleaseDate ? `Updated: ${currentVersionReleaseDate}` : undefined,
    ].filter(Boolean).join("\n\n"),
    author: text(raw.artistName),
    timestamp: currentVersionReleaseDate ?? releaseDate,
    domain: "apps.apple.com",
    sourceId: "app-store",
    meta: {
      evidenceType: "app-listing", appId, appName: title, country, description,
      price, currency, formattedPrice, averageUserRating, userRatingCount,
      releaseDate, currentVersionReleaseDate,
      bundleId: text(raw.bundleId), version: text(raw.version),
    },
  };
}

function normalizeReview(
  value: unknown,
  app: SourceItem,
  country: string,
  sourceUrl: string,
): SourceItem | undefined {
  const raw = record(value);
  const reviewId = numericId(label(raw?.id));
  const ratingText = label(raw?.["im:rating"]);
  const rating = ratingText ? Number(ratingText) : NaN;
  const title = label(raw?.title);
  const body = label(raw?.content);
  if (!raw || !reviewId || !Number.isInteger(rating) || rating < 1 || rating > 5 || (!title && !body)) return;

  const author = label(record(raw.author)?.name);
  const timestamp = date(label(raw.updated));
  const appId = app.meta!.appId as string;
  return {
    title: title ?? `${app.title} — customer review`,
    url: sourceUrl,
    content: [
      `App Store customer review for ${app.title} (app ID ${appId}, ${country}); rating: ${rating}/5; review ID: ${reviewId}.`,
      title, body,
    ].filter(Boolean).join("\n\n"),
    author, score: rating, timestamp,
    domain: "itunes.apple.com",
    sourceId: "app-store",
    meta: {
      evidenceType: "customer-review", appId, appName: app.title, appUrl: app.url,
      reviewId, rating, country, sourceUrl, version: label(raw["im:version"]),
    },
  };
}

class AppStoreRequestError extends Error {}

async function requestJson(
  fetchImpl: typeof fetch,
  url: string,
  context: "search" | "reviews",
  signal?: AbortSignal,
): Promise<unknown> {
  checkAbort(signal);
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, {
      headers: { Accept: "application/json", "User-Agent": "Iceberg/0.1 (+research)" },
      signal: controller.signal,
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) throw new AppStoreRequestError(`App Store ${context} request failed (${response.status})`);
    let value: unknown;
    try {
      value = await response.json();
    } catch {
      throw new AppStoreRequestError(`App Store ${context} returned invalid JSON`);
    }
    checkAbort(signal);
    if (timedOut) throw new Error("Timed out");
    return value;
  } catch (error) {
    checkAbort(signal);
    if (timedOut) throw new AppStoreRequestError(`App Store ${context} request timed out after ${REQUEST_TIMEOUT_MS}ms`);
    if (error instanceof AppStoreRequestError) throw error;
    throw new AppStoreRequestError(`App Store ${context} request failed`);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export function createAppStoreSource(opts?: { fetchImpl?: typeof fetch }): SourceModule {
  const fetchImpl = opts?.fetchImpl ?? fetch;

  return {
    id: "app-store",
    displayName: "App Store",
    estimateCost: () => 0,

    async fetch(params) {
      const started = Date.now();
      const warnings: string[] = [];
      const items: SourceItem[] = [];
      const result = () => ({ items, costUsd: 0, durationMs: Date.now() - started, warnings });
      checkAbort(params.signal);

      const countryInput = params.extraParams?.country ?? "US";
      if (typeof countryInput !== "string" || !/^[a-z]{2}$/i.test(countryInput.trim())) {
        throw new Error("App Store country must be a two-letter ISO country code");
      }
      const country = countryInput.trim().toUpperCase();
      const method = params.extraParams?.method ?? "apps";
      if (method !== "apps" && method !== "reviews") throw new Error("App Store method must be apps or reviews");
      const limit = Number.isFinite(params.maxItems) ? Math.min(MAX_ITEMS, Math.max(0, Math.floor(params.maxItems))) : 0;
      if (!limit) {
        warnings.push("App Store item limit is empty or invalid; no request was made");
        return result();
      }
      if (params.maxItems > MAX_ITEMS) warnings.push(`App Store item limit reduced to ${MAX_ITEMS}`);

      const searchLimit = method === "reviews" ? MAX_REVIEW_APPS : limit;
      const searchUrl = new URL("https://itunes.apple.com/search");
      searchUrl.searchParams.set("term", params.query);
      searchUrl.searchParams.set("country", country);
      searchUrl.searchParams.set("entity", "software");
      searchUrl.searchParams.set("limit", String(searchLimit));
      const search = record(await requestJson(fetchImpl, searchUrl.toString(), "search", params.signal));
      const rawApps: unknown[] = Array.isArray(search?.results) ? search.results : [];
      if (!Array.isArray(search?.results)) warnings.push("App Store search returned malformed results");
      const apps: SourceItem[] = [];
      const seenApps = new Set<string>();
      let malformedApps = 0;
      for (const raw of rawApps) {
        const app = normalizeApp(raw, country);
        if (!app) { malformedApps++; continue; }
        const appId = app.meta!.appId as string;
        if (seenApps.has(appId)) continue;
        seenApps.add(appId);
        apps.push(app);
      }
      if (malformedApps) warnings.push(`App Store skipped ${malformedApps} malformed app records`);
      if (apps.length >= searchLimit) warnings.push(`App Store search limited to ${searchLimit} apps; additional matches may exist`);
      const selectedApps = apps.slice(0, searchLimit);

      if (method === "apps") {
        items.push(...selectedApps);
      } else {
        warnings.push("App Store reviews cover at most three apps and one recent RSS page per app; this sample is not exhaustive");
        const seenReviews = new Set<string>();
        let malformedReviews = 0;
        for (const app of selectedApps) {
          if (items.length >= limit) break;
          checkAbort(params.signal);
          const appId = app.meta!.appId as string;
          const sourceUrl = `https://itunes.apple.com/${country.toLowerCase()}/rss/customerreviews/page=1/id=${appId}/sortby=mostrecent/json`;
          let payload: unknown;
          try {
            payload = await requestJson(fetchImpl, sourceUrl, "reviews", params.signal);
          } catch (error) {
            checkAbort(params.signal);
            warnings.push(`App Store partial review results: app ${appId} unavailable (${(error as Error).message})`);
            continue;
          }
          const feed = record(record(payload)?.feed);
          const entry = feed?.entry;
          if (!feed || (entry !== undefined && !Array.isArray(entry) && !record(entry))) {
            warnings.push(`App Store malformed reviews feed for app ${appId}`);
            continue;
          }
          const entries = Array.isArray(entry) ? entry : entry ? [entry] : [];
          for (const raw of entries) {
            // Some RSS feeds include the app itself as a non-review entry.
            if (record(raw) && !("im:rating" in (raw as Record<string, unknown>))) continue;
            const item = normalizeReview(raw, app, country, sourceUrl);
            if (!item) { malformedReviews++; continue; }
            const identity = `${appId}:${item.meta!.reviewId}`;
            if (seenReviews.has(identity)) continue;
            seenReviews.add(identity);
            if (items.length < limit) items.push(item);
          }
        }
        if (malformedReviews) warnings.push(`App Store skipped ${malformedReviews} malformed review records`);
        if (items.length >= limit) warnings.push(`App Store reviews limited to ${limit} items; additional reviews may exist`);
      }
      if (!items.length) warnings.push(`App Store ${method} returned zero usable items`);
      return result();
    },
  };
}
