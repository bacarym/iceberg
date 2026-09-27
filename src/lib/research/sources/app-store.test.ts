import { afterEach, describe, expect, it, vi } from "vitest";
import { createAppStoreSource } from "./app-store";

const app = {
  trackId: 123456789,
  trackName: "Pocket Budget",
  trackViewUrl: "https://apps.apple.com/fr/app/pocket-budget/id123456789?uo=4",
  artistName: "Example Studio",
  description: "Track household expenses with shared budgets.",
  price: 0,
  currency: "EUR",
  formattedPrice: "Gratuit",
  averageUserRating: 4.6,
  userRatingCount: 125,
  releaseDate: "2023-01-03T09:00:00Z",
  currentVersionReleaseDate: "2026-09-20T09:00:00Z",
  bundleId: "com.example.budget",
  version: "2.1",
};

function response(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status });
}

function review(id = "9001", body = "The shared budget sync keeps failing.") {
  return {
    id: { label: id },
    author: { name: { label: "Sam" }, uri: { label: "https://itunes.apple.com/author" } },
    title: { label: "Sync needs work" },
    content: { label: body },
    "im:rating": { label: "2" },
    "im:version": { label: "2.1" },
    updated: { label: "2026-09-22T08:00:00-07:00" },
  };
}

function sourceWith(fetchImpl: ReturnType<typeof vi.fn>) {
  return createAppStoreSource({ fetchImpl: fetchImpl as typeof fetch });
}

afterEach(() => vi.useRealTimers());

describe("app-store source", () => {
  it("searches the requested country and preserves app metadata at zero cost", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ results: [app] }));
    const source = sourceWith(fetchImpl);
    const params = { query: "budget & couples", maxItems: 10, extraParams: { country: "fr" } };
    const result = await source.fetch(params);
    expect(result.items).toHaveLength(1);
    const [requested, init] = fetchImpl.mock.calls[0];
    const url = new URL(requested);

    expect(source.id).toBe("app-store");
    expect(source.estimateCost(params)).toBe(0);
    expect(url.origin + url.pathname).toBe("https://itunes.apple.com/search");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      term: "budget & couples", country: "FR", entity: "software", limit: "10",
    });
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
    expect(result.costUsd).toBe(0);
    expect(result.items[0]).toMatchObject({
      title: app.trackName, url: app.trackViewUrl, author: app.artistName,
      sourceId: "app-store", domain: "apps.apple.com",
      timestamp: app.currentVersionReleaseDate,
      meta: {
        evidenceType: "app-listing", appId: "123456789", country: "FR",
        price: 0, currency: "EUR", averageUserRating: 4.6, userRatingCount: 125,
        releaseDate: app.releaseDate, currentVersionReleaseDate: app.currentVersionReleaseDate,
      },
    });
    expect(result.items[0].content).toContain(app.description);
    expect(result.items[0].content).toContain("4.6");
    expect(result.items[0].content).toContain("125");
    expect(result.items[0].content).toMatch(/listing/i);
  });

  it("defaults to US and constructs a safe canonical app URL when the supplied URL is invalid", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ results: [
      { trackId: 123, trackName: "Minimal", trackViewUrl: "https://outside.example/id123" },
    ] }));
    const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems: 5 });

    expect(new URL(fetchImpl.mock.calls[0][0]).searchParams.get("country")).toBe("US");
    expect(result.items[0].url).toBe("https://apps.apple.com/us/app/id123");
    expect(result.items[0].timestamp).toBeUndefined();
    expect(result.items[0].meta?.userRatingCount).toBeUndefined();
    expect(result.items[0].meta?.price).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("caps search and normalized apps at 50, deduplicates ids, and reports malformed records", async () => {
    const apps = Array.from({ length: 53 }, (_, i) => ({ ...app, trackId: i + 1 }));
    const fetchImpl = vi.fn().mockResolvedValue(response({ results: [null, {}, apps[0], ...apps] }));
    const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems: 500 });

    expect(new URL(fetchImpl.mock.calls[0][0]).searchParams.get("limit")).toBe("50");
    expect(result.items).toHaveLength(50);
    expect(new Set(result.items.map((item) => item.meta?.appId)).size).toBe(50);
    expect(result.warnings.join(" ")).toMatch(/limit|truncat/i);
    expect(result.warnings.join(" ")).toMatch(/malformed/i);
  });

  it("rounds fractional item limits down", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({ results: [app, { ...app, trackId: 2 }] }));
    const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems: 1.9 });
    expect(result.items).toHaveLength(1);
    expect(new URL(fetchImpl.mock.calls[0][0]).searchParams.get("limit")).toBe("1");
  });

  it.each([0, -1, NaN, Infinity])("does not request data for an invalid or empty limit %s", async (maxItems) => {
    const fetchImpl = vi.fn();
    const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.items).toEqual([]);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it.each([{ results: [] }, {}, { results: "bad" }, { results: [null, [], { trackName: "No ID" }] }])(
    "returns warnings for empty or malformed app search results %#", async (payload) => {
      const fetchImpl = vi.fn().mockResolvedValue(response(payload));
      const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems: 10 });
      expect(result.items).toEqual([]);
      expect(result.warnings.join(" ")).toMatch(/zero usable|empty/i);
    },
  );

  it("throws a clear error for a failed search request", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({}, 503));
    await expect(sourceWith(fetchImpl).fetch({ query: "x", maxItems: 10 })).rejects.toThrow(/search.*503/i);
  });

  it("throws a clear error for invalid search JSON", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("not JSON", { status: 200 }));
    await expect(sourceWith(fetchImpl).fetch({ query: "x", maxItems: 10 })).rejects.toThrow(/search.*JSON/i);
  });

  it("rejects invalid country and method before fetching", async () => {
    const fetchImpl = vi.fn();
    const source = sourceWith(fetchImpl);
    await expect(source.fetch({ query: "x", maxItems: 5, extraParams: { country: "../../other" } })).rejects.toThrow(/country/i);
    await expect(source.fetch({ query: "x", maxItems: 5, extraParams: { method: "lookup" } })).rejects.toThrow(/method/i);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps actual RSS reviews, nested author names and review identities without inventing dates", async () => {
    const undated = { ...review("9002"), updated: undefined };
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ results: [app] }))
      .mockResolvedValueOnce(response({ feed: { entry: [
        { id: { label: "app metadata" }, title: { label: "not a review" } },
        review(), review(), undated, null, { "im:rating": { label: "bad" } },
      ] } }));
    const result = await sourceWith(fetchImpl).fetch({ query: "budget", maxItems: 10, extraParams: { method: "reviews", country: "FR" } });
    const feedUrl = "https://itunes.apple.com/fr/rss/customerreviews/page=1/id=123456789/sortby=mostrecent/json";

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      title: "Sync needs work", author: "Sam", score: 2,
      url: feedUrl, timestamp: "2026-09-22T08:00:00-07:00",
      meta: { evidenceType: "customer-review", appId: "123456789", appName: "Pocket Budget", reviewId: "9001", rating: 2, country: "FR", sourceUrl: feedUrl },
    });
    expect(result.items[0].content).toContain("The shared budget sync keeps failing.");
    expect(result.items[0].content).toContain("Pocket Budget");
    expect(result.items[1].timestamp).toBeUndefined();
    expect(fetchImpl.mock.calls[1][0]).toBe(feedUrl);
    expect(result.warnings.join(" ")).toMatch(/malformed/i);
  });

  it("searches at most three distinct apps and only one recent RSS page per app", async () => {
    const apps = Array.from({ length: 5 }, (_, i) => ({ ...app, trackId: i + 1 }));
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ results: [apps[0], ...apps] }))
      .mockImplementation((url: string) => response({ feed: { entry: review(new URL(url).pathname.includes("id=1/") ? "901" : new URL(url).pathname.includes("id=2/") ? "902" : "903") } }));
    const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems: 50, extraParams: { method: "reviews" } });

    expect(new URL(fetchImpl.mock.calls[0][0]).searchParams.get("limit")).toBe("3");
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    for (const [url] of fetchImpl.mock.calls.slice(1)) {
      expect(url).toMatch(/^https:\/\/itunes\.apple\.com\/us\/rss\/customerreviews\/page=1\/id=\d+\/sortby=mostrecent\/json$/);
    }
    expect(result.items).toHaveLength(3);
    expect(result.warnings.join(" ")).toMatch(/one.*page|1.*page/i);
  });

  it("caps total reviews and stops requesting more apps once the limit is reached", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ results: [app, { ...app, trackId: 2 }] }))
      .mockResolvedValueOnce(response({ feed: { entry: [review(), review("9002"), review("9003")] } }));
    const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems: 2, extraParams: { method: "reviews" } });
    expect(result.items).toHaveLength(2);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.warnings.join(" ")).toMatch(/limit|truncat/i);
  });

  it("keeps successful reviews and reports a partial RSS request failure", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ results: [app, { ...app, trackId: 2 }] }))
      .mockResolvedValueOnce(response({}, 503))
      .mockResolvedValueOnce(response({ feed: { entry: [review()] } }));
    const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems: 10, extraParams: { method: "reviews" } });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].meta?.appId).toBe("2");
    expect(result.warnings.join(" ")).toMatch(/partial.*123456789.*503/i);
  });

  it("reports malformed RSS without returning invented reviews", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ results: [app] }))
      .mockResolvedValueOnce(response({ feed: { entry: "invalid" } }));
    const result = await sourceWith(fetchImpl).fetch({ query: "x", maxItems: 10, extraParams: { method: "reviews" } });
    expect(result.items).toEqual([]);
    expect(result.warnings.join(" ")).toMatch(/malformed/);
    expect(result.warnings.join(" ")).toMatch(/zero usable/);
  });

  it("does not fetch when already cancelled", async () => {
    const fetchImpl = vi.fn();
    const controller = new AbortController();
    controller.abort();
    await expect(sourceWith(fetchImpl).fetch({ query: "x", maxItems: 10, signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("propagates review cancellation instead of swallowing it as a partial failure", async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ results: [app] }))
      .mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        controller.abort();
      }));
    await expect(sourceWith(fetchImpl).fetch({ query: "x", maxItems: 10, signal: controller.signal, extraParams: { method: "reviews" } })).rejects.toMatchObject({ name: "AbortError" });
  });

  it("aborts a stalled HTTP request after eight seconds", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    }));
    const pending = sourceWith(fetchImpl).fetch({ query: "x", maxItems: 10 });
    await Promise.all([
      expect(pending).rejects.toThrow(/search.*timed out.*8000/i),
      vi.advanceTimersByTimeAsync(8_000),
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
