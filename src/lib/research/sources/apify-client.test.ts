import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ApifyClient, ApifyRequestError } from "./apify-client";
import { createApifyProductHuntSource } from "./apify-producthunt";
import { createApifyRedditSource } from "./apify-reddit";
import { createApifyTwitterSource } from "./apify-twitter";
import { createApifyYouTubeSource } from "./apify-youtube";

async function captureRejection(promise: Promise<unknown>): Promise<unknown> {
  let rejection: unknown;
  try {
    await promise;
  } catch (error) {
    rejection = error;
  }
  expect(rejection).toBeDefined();
  return rejection;
}

describe("ApifyClient", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const envSnapshot: Record<string, string | undefined> = {};

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    envSnapshot.APIFY_API_KEY = process.env.APIFY_API_KEY;
    envSnapshot.APIFY_API_KEY_FALLBACK = process.env.APIFY_API_KEY_FALLBACK;
    delete process.env.APIFY_API_KEY;
    delete process.env.APIFY_API_KEY_FALLBACK;
  });

  afterEach(() => {
    if (envSnapshot.APIFY_API_KEY === undefined) {
      delete process.env.APIFY_API_KEY;
    } else {
      process.env.APIFY_API_KEY = envSnapshot.APIFY_API_KEY;
    }
    if (envSnapshot.APIFY_API_KEY_FALLBACK === undefined) {
      delete process.env.APIFY_API_KEY_FALLBACK;
    } else {
      process.env.APIFY_API_KEY_FALLBACK = envSnapshot.APIFY_API_KEY_FALLBACK;
    }
  });

  it("runs an actor, polls until SUCCEEDED, returns dataset items", async () => {
    const runId = "run_xyz";
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "RUNNING", stats: { computeUnits: 0 } } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: runId,
              status: "SUCCEEDED",
              stats: { computeUnits: 0.05 },
              usageTotalUsd: 0.27,
              defaultDatasetId: "ds_1",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ title: "hi" }]), { status: 200 }),
      );

    const client = new ApifyClient("fake-key");
    const result = await client.runActor("someone/actor", { foo: "bar" }, {
      pollIntervalMs: 1,
      timeoutMs: 5000,
    });

    expect(result.items).toEqual([{ title: "hi" }]);
    expect(result.computeUnits).toBe(0.05);
    expect(result.usageTotalUsd).toBe(0.27);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("passes a pinned build and charge ceiling as actor start options", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r_options", status: "READY" } }), {
          status: 201,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: { status: "SUCCEEDED", defaultDatasetId: "ds_options" },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));

    const client = new ApifyClient("fake-key");
    await client.runActor("someone/actor", {}, {
      build: "0.0.596",
      maxTotalChargeUsd: 1.5,
      pollIntervalMs: 1,
      timeoutMs: 5000,
    });

    const startUrl = new URL(String(fetchMock.mock.calls[0][0]));
    expect(startUrl.searchParams.get("build")).toBe("0.0.596");
    expect(startUrl.searchParams.get("maxTotalChargeUsd")).toBe("1.5");
  });

  describe("optional final usage confirmation", () => {
    const runId = "run_final_usage";
    const items = [{ title: "actual ad" }];
    let statusReads: number;

    beforeEach(() => {
      vi.useFakeTimers();
      statusReads = 0;
    });

    afterEach(() => vi.useRealTimers());

    function mockRun(recheck: (init?: RequestInit) => Promise<Response>) {
      fetchMock.mockImplementation((url: string, init?: RequestInit) => {
        const path = new URL(url).pathname;
        if (path.endsWith("/runs")) {
          return Promise.resolve(new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), { status: 201 }));
        }
        if (path.includes("/datasets/")) return Promise.resolve(new Response(JSON.stringify(items)));
        statusReads++;
        if (statusReads === 1) {
          return Promise.resolve(new Response(JSON.stringify({ data: { id: runId, status: "SUCCEEDED", usageTotalUsd: 0, defaultDatasetId: "ds_final" } })));
        }
        return recheck(init);
      });
    }

    const options = { pollIntervalMs: 1, timeoutMs: 30_000, confirmFinalUsage: true };

    it("preserves data with unknown cost if settlement does not fit the deadline", async () => {
      mockRun(async () => new Response("should not be read"));
      const pending = new ApifyClient("fake-key").runActor("someone/actor", {}, { ...options, timeoutMs: 10_000 });
      await vi.advanceTimersByTimeAsync(1);
      const result = await pending;
      expect(result.items).toEqual(items);
      expect(result.usageTotalUsd).toBeUndefined();
      expect(statusReads).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each(["start", "status", "items", "json"])("bounds a stalled %s request and remote abort to the deadline plus one second", async (stage) => {
      fetchMock.mockImplementation((url: string) => {
        const path = new URL(url).pathname;
        if (path.endsWith("/abort")) return new Promise(() => undefined);
        if (path.endsWith("/runs")) {
          if (stage === "start") return new Promise(() => undefined);
          return Promise.resolve(Response.json({ data: { id: runId, status: "READY" } }));
        }
        if (path.includes("/datasets/")) {
          if (stage === "items") return new Promise(() => undefined);
          return Promise.resolve(Response.json(items));
        }
        if (stage === "status") return new Promise(() => undefined);
        if (stage === "json") return Promise.resolve({ ok: true, status: 200, json: () => new Promise(() => undefined) });
        return Promise.resolve(Response.json({ data: { id: runId, status: "SUCCEEDED", defaultDatasetId: "ds_final" } }));
      });
      const outcome = new ApifyClient("fake-key").runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 20 })
        .then(value => ({ value, error: undefined }), error => ({ value: undefined, error }));
      await vi.advanceTimersByTimeAsync(1_021);
      expect((await outcome).error).toMatchObject({ message: expect.stringMatching(/timed out after 20ms/i) });
      expect(fetchMock.mock.calls.filter(call => new URL(String(call[0])).pathname.endsWith("/runs"))).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("rechecks the same succeeded run after ten seconds and replaces preliminary zero", async () => {
      mockRun(async () => new Response(JSON.stringify({ data: { id: runId, status: "SUCCEEDED", usageTotalUsd: 0.029 } })));
      const pending = new ApifyClient("fake-key").runActor("someone/actor", {}, options);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(statusReads).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      const result = await pending;

      expect(statusReads).toBe(2);
      expect(result.usageTotalUsd).toBe(0.029);
      expect(result.items).toEqual(items);
      expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1);
      expect(fetchMock.mock.calls.filter(call => new URL(String(call[0])).pathname.includes("/actor-runs/"))
        .every(call => new URL(String(call[0])).pathname === `/v2/actor-runs/${runId}`)).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("retains a genuine zero returned by the final cost read", async () => {
      mockRun(async () => new Response(JSON.stringify({ data: { id: runId, status: "SUCCEEDED", usageTotalUsd: 0 } })));
      const pending = new ApifyClient("fake-key").runActor("someone/actor", {}, options);
      await vi.advanceTimersByTimeAsync(10_001);
      const result = await pending;
      expect(statusReads).toBe(2);
      expect(result.usageTotalUsd).toBe(0);
      expect(result.items).toEqual(items);
    });

    it.each([
      () => new Response("Failed", { status: 503 }),
      () => new Response("invalid JSON"),
      () => new Response(JSON.stringify({ data: { id: runId, status: "SUCCEEDED" } })),
      () => new Response(JSON.stringify({ data: { id: "another-run", status: "SUCCEEDED", usageTotalUsd: 0.029 } })),
      () => new Response(JSON.stringify({ data: { id: runId, status: "RUNNING", usageTotalUsd: 0 } })),
    ])("preserves results but makes the cost unknown when final usage cannot be confirmed %#", async (response) => {
      mockRun(async () => response());
      const pending = new ApifyClient("fake-key").runActor("someone/actor", {}, options);
      await vi.advanceTimersByTimeAsync(10_001);
      const result = await pending;
      expect(result.items).toEqual(items);
      expect(result.usageTotalUsd).toBeUndefined();
      expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1);
    });

    it("cancels the settlement wait without launching or aborting a second run", async () => {
      mockRun(async () => new Response("should not be read"));
      const controller = new AbortController();
      const outcome = new ApifyClient("fake-key").runActor("someone/actor", {}, { ...options, signal: controller.signal })
        .then(value => ({ value, error: undefined }), error => ({ value: undefined, error }));
      await vi.advanceTimersByTimeAsync(1);
      controller.abort();
      expect((await outcome).error).toMatchObject({ message: expect.stringMatching(/aborted/i) });
      expect(statusReads).toBe(1);
      expect(fetchMock.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("cancels an in-flight final usage read", async () => {
      mockRun(init => new Promise((_resolve, reject) => {
        init!.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }));
      const controller = new AbortController();
      const outcome = new ApifyClient("fake-key").runActor("someone/actor", {}, { ...options, signal: controller.signal })
        .then(value => ({ value, error: undefined }), error => ({ value: undefined, error }));
      await vi.advanceTimersByTimeAsync(10_001);
      controller.abort();
      expect((await outcome).error).toMatchObject({ message: expect.stringMatching(/aborted/i) });
      expect(statusReads).toBe(2);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("bounds a stalled final usage read to eight seconds and keeps the dataset", async () => {
      mockRun(init => new Promise((_resolve, reject) => {
        init!.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }));
      const pending = new ApifyClient("fake-key").runActor("someone/actor", {}, options);
      await vi.advanceTimersByTimeAsync(18_001);
      const result = await pending;
      expect(statusReads).toBe(2);
      expect(result.items).toEqual(items);
      expect(result.usageTotalUsd).toBeUndefined();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid charge ceilings before starting an actor",
    async (maxTotalChargeUsd) => {
      const client = new ApifyClient("fake-key");

      await expect(
        client.runActor("someone/actor", {}, { maxTotalChargeUsd }),
      ).rejects.toThrow("maxTotalChargeUsd");
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("fetches a bounded signed secondary dataset", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([{ text: "useful comment" }]), { status: 200 }),
    );
    const client = new ApifyClient("primary-key", "fallback-key");

    const items = await client.fetchDatasetItems<{ text: string }>(
      "https://api.apify.com/v2/datasets/ds_comments/items?signature=signed",
      { limit: 20 },
    );

    expect(items).toEqual([{ text: "useful comment" }]);
    const requested = new URL(String(fetchMock.mock.calls[0][0]));
    expect(requested.searchParams.get("signature")).toBe("signed");
    expect(requested.searchParams.get("limit")).toBe("20");
    expect(requested.searchParams.get("clean")).toBe("true");
    expect(requested.searchParams.has("token")).toBe(false);
  });

  it.each([
    "http://api.apify.com/v2/datasets/ds/items",
    "https://evil.example/v2/datasets/ds/items",
    "https://api.apify.com/v2/actor-runs/run/items",
  ])("rejects unsafe secondary dataset URLs", async (url) => {
    const client = new ApifyClient("primary-key");

    await expect(client.fetchDatasetItems(url, { limit: 20 })).rejects.toThrow(
      "dataset URL",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries an unsigned secondary dataset with primary then fallback credentials", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("restricted", { status: 401 }))
      .mockResolvedValueOnce(new Response("wrong account", { status: 403 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ text: "fallback comment" }]), { status: 200 }),
      );
    const client = new ApifyClient("primary-key", "fallback-key");

    const items = await client.fetchDatasetItems<{ text: string }>(
      "https://api.apify.com/v2/datasets/ds_private/items",
      { limit: 10 },
    );

    expect(items).toEqual([{ text: "fallback comment" }]);
    expect(String(fetchMock.mock.calls[1][0])).toContain("token=primary-key");
    expect(String(fetchMock.mock.calls[2][0])).toContain("token=fallback-key");
  });

  it("retries an unsigned secondary dataset with only the primary key", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("restricted", { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ text: "primary comment" }]), {
          status: 200,
        }),
      );
    const client = new ApifyClient("primary-key");

    const items = await client.fetchDatasetItems<{ text: string }>(
      "https://api.apify.com/v2/datasets/ds_private/items",
      { limit: 10 },
    );

    expect(items).toEqual([{ text: "primary comment" }]);
    expect(String(fetchMock.mock.calls[1][0])).toContain("token=primary-key");
  });

  it("throws when actor FAILED", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r1", status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r1", status: "FAILED" } }), { status: 200 }),
      );

    const client = new ApifyClient("fake-key");
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    ).rejects.toThrow(/FAILED/);
  });

  it("times out when polling exceeds timeoutMs", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (String(url).includes("/runs?")) {
        return Promise.resolve(
          new Response(JSON.stringify({ data: { id: "r1", status: "READY" } }), { status: 201 }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ data: { id: "r1", status: "RUNNING" } }), { status: 200 }),
      );
    });

    const client = new ApifyClient("fake-key");
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 5, timeoutMs: 20 }),
    ).rejects.toThrow(/timed out/i);
  });

  it("aborts when signal is triggered", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (String(url).includes("/runs?")) {
        return Promise.resolve(
          new Response(JSON.stringify({ data: { id: "r1", status: "READY" } }), { status: 201 }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ data: { id: "r1", status: "RUNNING" } }), { status: 200 }),
      );
    });

    const controller = new AbortController();
    const client = new ApifyClient("fake-key");
    const p = client.runActor("someone/actor", {}, {
      pollIntervalMs: 5,
      timeoutMs: 5000,
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 10);
    await expect(p).rejects.toThrow(/aborted/i);
    expect(
      fetchMock.mock.calls.some((call) =>
        String(call[0]).includes("/actor-runs/r1/abort"),
      ),
    ).toBe(true);
  });

  it("retries actor start once with fallback key on explicit 401 rejection", async () => {
    const runId = "run_fb";
    fetchMock
      .mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: runId,
              status: "SUCCEEDED",
              stats: { computeUnits: 0.02 },
              defaultDatasetId: "ds_fb",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ title: "fallback ok" }]), { status: 200 }),
      );

    const client = new ApifyClient("primary-key", "fallback-key");
    const result = await client.runActor("someone/actor", {}, {
      pollIntervalMs: 1,
      timeoutMs: 5000,
    });

    expect(result.items).toEqual([{ title: "fallback ok" }]);
    expect(String(fetchMock.mock.calls[0][0])).toContain("token=primary-key");
    expect(String(fetchMock.mock.calls[1][0])).toContain("token=fallback-key");
    expect(String(fetchMock.mock.calls[2][0])).toContain("token=fallback-key");
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("/runs?"))).toHaveLength(2);
  });

  it("fromEnv uses fallback-only when primary is absent", async () => {
    process.env.APIFY_API_KEY_FALLBACK = "fallback-only-key";
    const runId = "run_fb_only";
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: runId,
              status: "SUCCEEDED",
              stats: { computeUnits: 0.01 },
              defaultDatasetId: "ds_fb_only",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ ok: true }]), { status: 200 }),
      );

    const client = ApifyClient.fromEnv();
    const result = await client.runActor("someone/actor", {}, {
      pollIntervalMs: 1,
      timeoutMs: 5000,
    });

    expect(result.items).toEqual([{ ok: true }]);
    expect(String(fetchMock.mock.calls[0][0])).toContain("token=fallback-only-key");
    expect(String(fetchMock.mock.calls[1][0])).toContain("token=fallback-only-key");
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("/runs?"))).toHaveLength(1);
  });

  it("fromEnv throws a clear error when both keys are absent", () => {
    expect(() => ApifyClient.fromEnv()).toThrow(
      /no API key configured/i,
    );
    expect(() => ApifyClient.fromEnv()).toThrow(/APIFY_API_KEY/);
  });

  it("fromEnv deduplicates identical primary and fallback keys", async () => {
    process.env.APIFY_API_KEY = "same-key";
    process.env.APIFY_API_KEY_FALLBACK = "same-key";

    fetchMock.mockResolvedValueOnce(
      new Response("Unauthorized", { status: 401 }),
    );

    const client = ApifyClient.fromEnv();
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    ).rejects.toMatchObject({
      context: { stage: "start", httpStatus: 401 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not retry start POST on ambiguous network error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    const client = new ApifyClient("primary-key", "fallback-key");
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    ).rejects.toMatchObject({
      context: { stage: "start" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not issue a second start POST after terminal FAILED status", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r1", status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r1", status: "FAILED" } }), { status: 200 }),
      );

    const client = new ApifyClient("primary-key", "fallback-key");
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    ).rejects.toThrow(/FAILED/);
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("/runs?"))).toHaveLength(1);
  });

  it("does not fallback when status fetch fails after run started", async () => {
    const runId = "run_status_fail";
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(new Response("Forbidden", { status: 403 }));

    const client = new ApifyClient("primary-key", "fallback-key");
    let caught: unknown;
    try {
      await client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect((caught as ApifyRequestError).context).toEqual({
      stage: "status",
      httpStatus: 403,
      runId,
    });
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("/runs?"))).toHaveLength(1);
    expect(String((caught as Error).message)).not.toContain("primary-key");
    expect(String((caught as Error).message)).not.toContain("fallback-key");
  });

  it("does not fallback when items fetch fails after run succeeded", async () => {
    const runId = "run_items_fail";
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: runId,
              status: "SUCCEEDED",
              stats: { computeUnits: 0.01 },
              defaultDatasetId: "ds_x",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response("Rate limited", { status: 429 }));

    const client = new ApifyClient("primary-key", "fallback-key");
    let caught: unknown;
    try {
      await client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect((caught as ApifyRequestError).context).toEqual({
      stage: "items",
      httpStatus: 429,
      runId,
    });
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes("/runs?"))).toHaveLength(1);
  });

  it("does not fallback on 5xx during actor start", async () => {
    fetchMock.mockResolvedValueOnce(new Response("Server error", { status: 503 }));

    const client = new ApifyClient("primary-key", "fallback-key");
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    ).rejects.toMatchObject({
      context: { stage: "start", httpStatus: 503 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not leak response body or network error secrets in start error message", async () => {
    const secretInBody = "apify_secret_xyz123";
    fetchMock.mockResolvedValueOnce(
      new Response(`Invalid token ${secretInBody}`, { status: 401 }),
    );

    const client = new ApifyClient("primary-key");
    let caught: unknown;
    try {
      await client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect((caught as Error).message).toBe("Apify actor start failed (401)");
    expect((caught as Error).message).not.toContain(secretInBody);
    expect((caught as Error).message).not.toContain("Invalid token");

    fetchMock.mockRejectedValueOnce(
      new TypeError(`Network failed for token=net_secret_abc`),
    );

    const clientWithFallback = new ApifyClient("primary-key", "fallback-key");
    try {
      await clientWithFallback.runActor("someone/actor", {}, {
        pollIntervalMs: 1,
        timeoutMs: 5000,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect((caught as Error).message).toBe("Apify actor start failed");
    expect((caught as Error).message).not.toContain("net_secret_abc");
    expect((caught as Error).message).not.toContain("Network failed");
  });

  it("does not issue fallback start POST when deadline expired after primary rejection", async () => {
    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValueOnce(1000).mockReturnValue(1101);

    fetchMock.mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));

    const client = new ApifyClient("primary-key", "fallback-key");
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 100 }),
    ).rejects.toThrow(/timed out/i);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    nowSpy.mockRestore();
  });

  it("does not issue fallback start POST at the exact deadline", async () => {
    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValueOnce(1000).mockReturnValue(1100);
    fetchMock.mockResolvedValueOnce(new Response("Unauthorized", { status: 401 }));

    const client = new ApifyClient("primary-key", "fallback-key");
    const caught = await captureRejection(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 100 }),
    );

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect(caught).toMatchObject({ context: { stage: "start" } });
    expect((caught as Error).message).toMatch(/timed out/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    nowSpy.mockRestore();
  });

  it("does not issue fallback start POST when aborted after primary rejection", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(async () => {
      controller.abort();
      return new Response("Unauthorized", { status: 401 });
    });

    const client = new ApifyClient("primary-key", "fallback-key");
    const caught = await captureRejection(
      client.runActor("someone/actor", {}, {
        pollIntervalMs: 1,
        timeoutMs: 5000,
        signal: controller.signal,
      }),
    );

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect(caught).toMatchObject({ context: { stage: "start" } });
    expect((caught as Error).message).toMatch(/aborted/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sanitizes status network errors and preserves post-start context", async () => {
    const runId = "run_status_network";
    const leakedToken = "status_secret_token";
    const rawTransportMessage = `Transport exploded for ?token=${leakedToken}`;
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), {
          status: 201,
        }),
      )
      .mockRejectedValueOnce(
        new TypeError(rawTransportMessage),
      );

    const client = new ApifyClient("primary-key");
    const caught = await captureRejection(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    );

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect(caught).toMatchObject({
      context: { stage: "status", runId },
    });
    expect((caught as Error).message).not.toContain(leakedToken);
    expect((caught as Error).message).not.toContain("Transport exploded");
  });

  it("sanitizes items network errors and preserves post-start context", async () => {
    const runId = "run_items_network";
    const leakedToken = "items_secret_token";
    const rawTransportMessage = `Socket exploded for ?token=${leakedToken}`;
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), {
          status: 201,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              status: "SUCCEEDED",
              stats: { computeUnits: 0.01 },
              defaultDatasetId: "ds_network",
            },
          }),
          { status: 200 },
        ),
      )
      .mockRejectedValueOnce(
        new TypeError(rawTransportMessage),
      );

    const client = new ApifyClient("primary-key");
    const caught = await captureRejection(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    );

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect(caught).toMatchObject({
      context: { stage: "items", runId },
    });
    expect((caught as Error).message).not.toContain(leakedToken);
    expect((caught as Error).message).not.toContain("Socket exploded");
  });

  it("returns a structured error for a malformed successful start payload", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { status: "READY" } }), { status: 201 }),
    );

    const client = new ApifyClient("primary-key");
    const caught = await captureRejection(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    );

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect(caught).toMatchObject({
      context: { stage: "start", httpStatus: 201 },
    });
  });

  it("returns a structured error for malformed successful status JSON", async () => {
    const runId = "run_bad_status_json";
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), {
          status: 201,
        }),
      )
      .mockResolvedValueOnce(new Response("{invalid", { status: 200 }));

    const client = new ApifyClient("primary-key");
    const caught = await captureRejection(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    );

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect(caught).toMatchObject({
      context: { stage: "status", httpStatus: 200, runId },
    });
  });

  it("returns a structured error for a malformed successful status payload", async () => {
    const runId = "run_bad_status_shape";
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), {
          status: 201,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { stats: {} } }), { status: 200 }),
      );

    const client = new ApifyClient("primary-key");
    const caught = await captureRejection(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    );

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect(caught).toMatchObject({
      context: { stage: "status", httpStatus: 200, runId },
    });
  });

  it("returns a structured error when successful items JSON is not an array", async () => {
    const runId = "run_bad_items_shape";
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), {
          status: 201,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              status: "SUCCEEDED",
              defaultDatasetId: "ds_bad_items",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ item: "not-an-array" }), { status: 200 }),
      );

    const client = new ApifyClient("primary-key");
    const caught = await captureRejection(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    );

    expect(caught).toBeInstanceOf(ApifyRequestError);
    expect(caught).toMatchObject({
      context: { stage: "items", httpStatus: 200, runId },
    });
  });

  it.each([
    ["reddit", createApifyRedditSource],
    ["twitter", createApifyTwitterSource],
    ["youtube", createApifyYouTubeSource],
    ["producthunt", createApifyProductHuntSource],
  ])("preserves ApifyRequestError context through the %s adapter", async (_name, createSource) => {
    const original = new ApifyRequestError(
      "Apify status request failed",
      { stage: "status", httpStatus: 503, runId: "run_adapter" },
    );
    const source = createSource({
      actorId: "test/actor",
      client: { runActor: vi.fn().mockRejectedValue(original) },
    });

    const caught = await captureRejection(
      source.fetch({ query: "test", maxItems: 1 }),
    );

    expect(caught).toBe(original);
    expect(caught).toMatchObject({
      context: { stage: "status", httpStatus: 503, runId: "run_adapter" },
    });
  });
});
