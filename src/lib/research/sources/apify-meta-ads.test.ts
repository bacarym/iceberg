import { afterEach, describe, expect, it, vi } from "vitest";
import { ApifyClient, ApifyRequestError } from "./apify-client";
import type { ApifyRunOpts, ApifyRunResult } from "./apify-client";
import { createApifyMetaAdsSource } from "./apify-meta-ads";

const ad = {
  adArchiveID: "123456789012345",
  pageID: "456789",
  pageName: "Budget Studio",
  isActive: true,
  startDateFormatted: "2026-09-01T07:00:00.000Z",
  snapshot: {
    pageName: "Snapshot Studio",
    title: "Save more together",
    body: { text: "Our app makes household budgeting effortless." },
    caption: "itunes.apple.com",
    linkUrl: "https://apps.apple.com/us/app/pocket-budget/id123456789?ct=meta",
    cards: [
      { title: "Shared budgets", body: "Plan as a couple", linkUrl: "https://budget.example/couples" },
      { title: "Family budgets", body: { text: "Plan as a family" }, linkUrl: "https://budget.example/families" },
    ],
  },
};

function runResult(items: unknown[], usageTotalUsd?: number) {
  return { runId: "run-1", status: "SUCCEEDED" as const, computeUnits: 0.2, usageTotalUsd, items };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("apify-meta-ads source", () => {
  it("rejects Meta recommendations that do not match the query, ignoring inputUrl", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([{ ...ad, inputUrl: 'https://facebook.com/ads/library/?q="headspace.com"' }], 0.005));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "headspace.com", maxItems: 5 });
    expect(result.items).toEqual([]);
    expect(result.warnings.join(" ")).toMatch(/unrelated|query/i);
    expect(result.costUsd).toBe(0.005);
  });
  it.each(["headspace.com", '"sleep tracker"'])("uses AppScout exact-phrase search for an unambiguous query: %s", async (query) => {
    const runActor = vi.fn().mockResolvedValue(runResult([ad], 0.005));
    await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query, maxItems: 5 });
    const url = new URL(runActor.mock.calls[0][1].startUrls[0].url);
    expect(url.searchParams.get("search_type")).toBe("keyword_exact_phrase");
    expect(url.searchParams.get("q")).toBe(`"${query.replace(/^"|"$/g, "")}"`);
  });
  it("uses one bounded active keyword search with explicit country and spending cap", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([ad], 0.005));
    const controller = new AbortController();
    const source = createApifyMetaAdsSource({ client: { runActor } });
    const result = await source.fetch({ query: "budget & couples", maxItems: 100, extraParams: { country: "fr", startUrls: [{ url: "https://bad.example" }] }, signal: controller.signal });
    const [actorId, input, opts] = runActor.mock.calls[0];
    const url = new URL(input.startUrls[0].url);

    expect(source.id).toBe("apify-meta-ads");
    expect(actorId).toBe("apify/facebook-ads-scraper");
    expect(input).toEqual({ startUrls: [{ url: url.toString() }], resultsLimit: 50, isDetailsPerAd: false, activeStatus: "active", enrichWithEcommerceData: false });
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/ads/library/");
    expect(Object.fromEntries(url.searchParams)).toEqual({ country: "FR", q: "budget & couples", search_type: "keyword_unordered", active_status: "active", ad_type: "all", media_type: "all" });
    expect(opts).toEqual({ signal: controller.signal, timeoutMs: 180_000, maxTotalChargeUsd: 0.5, confirmFinalUsage: true });
    expect(result.costUsd).toBe(0.005);
    expect(result.warnings.join(" ")).toMatch(/limit/i);
  });

  it("normalizes advertiser, dates, actual destinations and all carousel claims", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([ad], 0.0058));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "budget", maxItems: 5 });
    const item = result.items[0];

    expect(item).toMatchObject({
      title: "Save more together", author: "Budget Studio",
      sourceId: "apify-meta-ads", domain: "facebook.com",
      url: "https://www.facebook.com/ads/library/?id=123456789012345",
      timestamp: ad.startDateFormatted,
      meta: {
        evidenceType: "advertisement", adId: ad.adArchiveID, pageId: ad.pageID,
        isActive: true, status: "active", country: "US",
        landingUrl: ad.snapshot.linkUrl,
        landingUrls: [ad.snapshot.linkUrl, "https://budget.example/couples", "https://budget.example/families"],
        raw: ad,
      },
    });
    expect(item.content).toContain(ad.snapshot.body.text);
    expect(item.content).toContain("Shared budgets");
    expect(item.content).toContain("Plan as a family");
    expect(item.content).toContain(ad.snapshot.linkUrl);
    expect(item.content).toMatch(/advertiser claims/i);
    expect(item.content).toMatch(/not verified/i);
    expect(item.score).toBeUndefined();
    expect(item.meta?.spend).toBeUndefined();
    expect(new URL(runActor.mock.calls[0][1].startUrls[0].url).searchParams.get("country")).toBe("US");
  });

  it("uses card destinations when snapshot only provides a display caption", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([{
      adArchiveId: "123", pageId: 42,
      snapshot: { pageName: "Card Studio", caption: "apps.apple.com", body: "Ad copy", cards: [{ linkUrl: "https://apps.apple.com/fr/app/id999", title: "Card title" }] },
    }]));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 5 });
    expect(result.items[0]).toMatchObject({ author: "Card Studio", title: "Card title", meta: { adId: "123", pageId: "42", landingUrl: "https://apps.apple.com/fr/app/id999", status: "unknown" } });
    expect(result.items[0].meta?.isActive).toBeUndefined();
    expect(result.items[0].timestamp).toBeUndefined();
  });

  it("never treats caption domains as a landing URL", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([{ adArchiveID: "1", snapshot: { title: "Known title", caption: "apps.apple.com" } }]));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 5 });
    expect(result.items[0].meta?.landingUrl).toBeUndefined();
    expect(result.items[0].meta?.landingUrls).toEqual([]);
  });

  it("keeps ads with only a title or actual link while skipping unusable records", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([
      null, [], {}, { adArchiveID: "1", snapshot: null },
      { adArchiveID: "2", snapshot: { title: "Title only", cards: [null, false] } },
      { adArchiveID: "3", snapshot: { linkUrl: "https://example.com/product" } },
      { adArchiveID: "../../bad", snapshot: { title: "Bad ID" } },
    ]));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 10 });
    expect(result.items.map((item) => item.meta?.adId)).toEqual(["2", "3"]);
    expect(result.warnings.join(" ")).toMatch(/malformed|unusable/i);
  });

  it("preserves inactive status and converts source epoch dates", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([{
      adArchiveID: "1", isActive: false, status: "INACTIVE", startDate: 1_750_000_000, endDate: "1750100000",
      snapshot: { body: "A prior campaign" },
    }]));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 5 });
    expect(result.items[0]).toMatchObject({ timestamp: "2025-06-15T15:06:40.000Z", meta: { status: "INACTIVE", isActive: false, startedAt: "2025-06-15T15:06:40.000Z", endedAt: "2025-06-16T18:53:20.000Z" } });
  });

  it("deduplicates by ad id and caps normalized outputs to the requested maximum", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([ad, ad, { ...ad, adArchiveID: "2" }, { ...ad, adArchiveID: "3" }]));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 2 });
    expect(result.items.map((item) => item.meta?.adId)).toEqual([ad.adArchiveID, "2"]);
    expect(result.warnings.join(" ")).toMatch(/limit|truncat/i);
    expect(runActor.mock.calls[0][1].resultsLimit).toBe(2);
  });

  it("caps normalized outputs at 50 even when the provider returns more", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult(Array.from({ length: 60 }, (_, i) => ({ ...ad, adArchiveID: String(i + 1) }))));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 500 });
    expect(result.items).toHaveLength(50);
  });

  it.each([0, -1, NaN, Infinity])("does not launch a paid run for an invalid or empty item limit %s", async (maxItems) => {
    const runActor = vi.fn();
    const source = createApifyMetaAdsSource({ client: { runActor } });
    const result = await source.fetch({ query: "x", maxItems });
    expect(runActor).not.toHaveBeenCalled();
    expect(result.items).toEqual([]);
    expect(result.costUsd).toBe(0);
    expect(source.estimateCost({ query: "x", maxItems })).toBe(0);
  });

  it("rejects invalid country before launching the actor", async () => {
    const runActor = vi.fn();
    await expect(createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 5, extraParams: { country: "ALL" } })).rejects.toThrow(/country/i);
    expect(runActor).not.toHaveBeenCalled();
  });

  it("returns clear warnings for an empty dataset", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([], 0));
    const result = await createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 10 });
    expect(result.items).toEqual([]);
    expect(result.warnings.join(" ")).toMatch(/zero usable/i);
    expect(result.costUsd).toBe(0);
  });

  it("estimates cost conservatively and prefers actual charged usage including zero", async () => {
    const runActor = vi.fn().mockResolvedValue(runResult([ad], 0));
    const source = createApifyMetaAdsSource({ client: { runActor } });
    expect(source.estimateCost({ query: "x", maxItems: 5 })).toBeCloseTo(0.029);
    expect(source.estimateCost({ query: "x", maxItems: 500 })).toBeCloseTo(0.29);
    expect((await source.fetch({ query: "x", maxItems: 5 })).costUsd).toBe(0);
    runActor.mockResolvedValueOnce(runResult([ad, { ...ad, adArchiveID: "2" }]));
    const estimated = await source.fetch({ query: "x", maxItems: 5 });
    expect(estimated.costUsd).toBeCloseTo(0.0116);
    expect(estimated.warnings.join(" ")).toMatch(/cost.*estimat/i);
  });

  it("reads the actor override and uses the existing environment-backed Apify client", async () => {
    vi.stubEnv("APIFY_META_ADS_ACTOR_ID", "example/custom-meta");
    const runActor = vi.fn().mockResolvedValue(runResult([], 0));
    const fromEnv = vi.spyOn(ApifyClient, "fromEnv").mockReturnValue({ runActor } as unknown as ApifyClient);
    await createApifyMetaAdsSource().fetch({ query: "x", maxItems: 5 });
    expect(fromEnv).toHaveBeenCalledTimes(1);
    expect(runActor.mock.calls[0][0]).toBe("example/custom-meta");
  });

  it("reports a missing Apify configuration clearly without launching any request", async () => {
    vi.stubEnv("APIFY_API_KEY", "");
    vi.stubEnv("APIFY_API_KEY_FALLBACK", "");
    await expect(createApifyMetaAdsSource().fetch({ query: "x", maxItems: 5 })).rejects.toThrow(/no API key configured/);
  });

  it.each(["FAILED", "ABORTED", "TIMED-OUT"])("throws for a terminal actor status %s", async (status) => {
    const runActor = vi.fn().mockResolvedValue({ ...runResult([ad]), status });
    await expect(createApifyMetaAdsSource({ client: { runActor } }).fetch({ query: "x", maxItems: 5 })).rejects.toThrow(status);
  });

  it("preserves known client errors and sanitizes unexpected errors", async () => {
    const error = new ApifyRequestError("Apify actor start failed (403)", { stage: "start", httpStatus: 403 });
    const runActor = vi.fn().mockRejectedValueOnce(error).mockRejectedValueOnce(new Error("https://api.apify.com/private?token=secret"));
    const source = createApifyMetaAdsSource({ client: { runActor } });
    await expect(source.fetch({ query: "x", maxItems: 5 })).rejects.toBe(error);
    await expect(source.fetch({ query: "x", maxItems: 5 })).rejects.toThrow(/^apify-meta-ads fetch failed$/);
  });

  it("does not start an already cancelled run and passes cancellation to the client", async () => {
    const controller = new AbortController();
    const runActor = vi.fn((_actor: string, _input: unknown, opts?: ApifyRunOpts) => new Promise<ApifyRunResult>((_resolve, reject) => {
      opts!.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      controller.abort();
    }));
    const source = createApifyMetaAdsSource({ client: { runActor } });
    await expect(source.fetch({ query: "x", maxItems: 5, signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(runActor).toHaveBeenCalledTimes(1);
    await expect(source.fetch({ query: "x", maxItems: 5, signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(runActor).toHaveBeenCalledTimes(1);
  });
});
