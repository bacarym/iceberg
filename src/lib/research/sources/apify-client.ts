export interface ApifyRunOpts {
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  build?: string;
  maxTotalChargeUsd?: number;
  /** Re-read usage after a 10s settlement delay; unavailable costs stay undefined. */
  confirmFinalUsage?: boolean;
}

export interface ApifyRunResult<T = unknown> {
  runId: string;
  items: T[];
  computeUnits: number;
  usageTotalUsd?: number;
  status: "SUCCEEDED" | "FAILED" | "ABORTED" | "TIMED-OUT";
}

export interface ApifyDatasetOpts {
  limit: number;
  signal?: AbortSignal;
}

export interface ApifyRequestFailureContext {
  stage: "start" | "status" | "items";
  httpStatus?: number;
  runId?: string;
}

const APIFY_BASE = "https://api.apify.com/v2";

const START_FALLBACK_STATUSES = new Set([401, 402, 403, 429]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function withAbort<T>(pending: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return pending;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Apify request aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
    if (signal.aborted) onAbort();
  });
}

function requestFailurePrefix(
  stage: ApifyRequestFailureContext["stage"],
): string {
  if (stage === "start") return "Apify actor start";
  if (stage === "status") return "Apify status fetch";
  return "Apify items fetch";
}

export class ApifyRequestError extends Error {
  readonly context: ApifyRequestFailureContext;
  readonly retryableWithFallback: boolean;

  constructor(
    message: string,
    context: ApifyRequestFailureContext,
    opts?: { retryableWithFallback?: boolean },
  ) {
    super(message);
    this.name = "ApifyRequestError";
    this.context = context;
    this.retryableWithFallback = opts?.retryableWithFallback ?? false;
  }
}

export class ApifyClient {
  constructor(
    private apiKey: string,
    private fallbackApiKey?: string,
  ) {
    if (!apiKey) {
      throw new Error("ApifyClient: apiKey is required");
    }
  }

  static fromEnv(): ApifyClient {
    const primary = process.env.APIFY_API_KEY?.trim() || undefined;
    const fallbackRaw = process.env.APIFY_API_KEY_FALLBACK?.trim() || undefined;

    if (!primary && !fallbackRaw) {
      throw new Error(
        "Apify: no API key configured (set APIFY_API_KEY or APIFY_API_KEY_FALLBACK)",
      );
    }

    const effectivePrimary = primary ?? fallbackRaw!;
    const effectiveFallback =
      fallbackRaw && fallbackRaw !== effectivePrimary ? fallbackRaw : undefined;

    return new ApifyClient(effectivePrimary, effectiveFallback);
  }

  async runActor<T = unknown>(
    actorId: string,
    input: unknown,
    opts: ApifyRunOpts = {},
  ): Promise<ApifyRunResult<T>> {
    const timeoutMs = opts.timeoutMs ?? 3 * 60 * 1000;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error("Apify timeoutMs must be a positive finite number");
    }
    const controller = new AbortController();
    let timedOut = false;
    const onAbort = () => controller.abort();
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    if (opts.signal?.aborted) controller.abort();
    try {
      return await this.runActorWithDeadline<T>(actorId, input, { ...opts, signal: controller.signal });
    } catch (error) {
      if (timedOut) {
        throw new ApifyRequestError(`Apify run timed out after ${timeoutMs}ms`,
          error instanceof ApifyRequestError ? error.context : { stage: "status" });
      }
      if (opts.signal?.aborted) {
        throw new ApifyRequestError("Apify run aborted by signal",
          error instanceof ApifyRequestError ? error.context : { stage: "status" });
      }
      throw error;
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
    }
  }

  private async runActorWithDeadline<T>(
    actorId: string,
    input: unknown,
    opts: ApifyRunOpts,
  ): Promise<ApifyRunResult<T>> {
    if (
      opts.maxTotalChargeUsd !== undefined &&
      (!Number.isFinite(opts.maxTotalChargeUsd) || opts.maxTotalChargeUsd <= 0)
    ) {
      throw new Error("Apify maxTotalChargeUsd must be a positive finite number");
    }
    if (opts.build !== undefined && !opts.build.trim()) {
      throw new Error("Apify build must be non-empty");
    }

    const pollIntervalMs = opts.pollIntervalMs ?? 2000;
    const timeoutMs = opts.timeoutMs ?? 3 * 60 * 1000;
    const deadline = Date.now() + timeoutMs;

    let activeKey = this.apiKey;
    let startJson: { data: { id: string; status: string } };

    try {
      startJson = await this.startActor(actorId, input, activeKey, opts);
    } catch (err) {
      if (
        err instanceof ApifyRequestError &&
        err.retryableWithFallback &&
        this.fallbackApiKey &&
        this.fallbackApiKey !== activeKey
      ) {
        if (opts.signal?.aborted) {
          throw new ApifyRequestError("Apify actor start aborted", {
            stage: "start",
          });
        }
        if (Date.now() >= deadline) {
          throw new ApifyRequestError(
            `Apify actor start timed out after ${timeoutMs}ms`,
            { stage: "start" },
          );
        }
        activeKey = this.fallbackApiKey;
        startJson = await this.startActor(actorId, input, activeKey, opts);
      } else {
        throw err;
      }
    }

    const runId = startJson.data.id;
    let abortRequested = false;
    const abortRemote = async () => {
      if (abortRequested) return;
      abortRequested = true;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1_000);
      try {
        await withAbort(fetch(
          `${APIFY_BASE}/actor-runs/${encodeURIComponent(runId)}/abort?token=${encodeURIComponent(activeKey)}`,
          { method: "POST", signal: controller.signal },
        ), controller.signal);
      } catch {
        // Best effort: preserve the original cancellation or timeout error.
      } finally {
        clearTimeout(timer);
      }
    };

    let last: {
      status: string;
      computeUnits: number;
      usageTotalUsd?: number;
      defaultDatasetId?: string;
    } = { status: startJson.data.status, computeUnits: 0 };

    while (true) {
      if (opts.signal?.aborted) {
        await abortRemote();
        throw new ApifyRequestError("Apify run aborted by signal", {
          stage: "status",
          runId,
        });
      }
      if (Date.now() >= deadline) {
        await abortRemote();
        throw new ApifyRequestError(
          `Apify run timed out after ${timeoutMs}ms`,
          { stage: "status", runId },
        );
      }

      try {
        await new Promise<void>((resolve, reject) => {
          const onAbort = () => {
            clearTimeout(timer);
            opts.signal?.removeEventListener("abort", onAbort);
            reject(
              new ApifyRequestError("Apify run aborted by signal", {
                stage: "status",
                runId,
              }),
            );
          };
          const timer = setTimeout(() => {
            opts.signal?.removeEventListener("abort", onAbort);
            resolve();
          }, pollIntervalMs);
          opts.signal?.addEventListener("abort", onAbort, { once: true });
          if (opts.signal?.aborted) onAbort();
        });
      } catch (error) {
        await abortRemote();
        throw error;
      }

      let statusResponse: { value: unknown; httpStatus: number };
      try {
        statusResponse = await this.requestJson(
          "status",
          `${APIFY_BASE}/actor-runs/${runId}?token=${activeKey}`,
          { signal: opts.signal },
          runId,
        );
      } catch (error) {
        if (opts.signal?.aborted) {
          await abortRemote();
          throw new ApifyRequestError("Apify run aborted by signal", {
            stage: "status",
            runId,
          });
        }
        throw error;
      }
      if (
        !isRecord(statusResponse.value) ||
        !isRecord(statusResponse.value.data) ||
        typeof statusResponse.value.data.status !== "string"
      ) {
        throw new ApifyRequestError(
          "Apify status fetch returned malformed data",
          { stage: "status", httpStatus: statusResponse.httpStatus, runId },
        );
      }
      const statusJson = statusResponse.value.data;
      const stats = isRecord(statusJson.stats) ? statusJson.stats : undefined;
      last = {
        status: statusJson.status as string,
        computeUnits:
          typeof stats?.computeUnits === "number" ? stats.computeUnits : 0,
        usageTotalUsd:
          typeof statusJson.usageTotalUsd === "number" &&
          Number.isFinite(statusJson.usageTotalUsd) &&
          statusJson.usageTotalUsd >= 0
            ? statusJson.usageTotalUsd
            : undefined,
        defaultDatasetId:
          typeof statusJson.defaultDatasetId === "string"
            ? statusJson.defaultDatasetId
            : undefined,
      };

      if (last.status === "SUCCEEDED") break;
      if (
        last.status === "FAILED" ||
        last.status === "ABORTED" ||
        last.status === "TIMED-OUT"
      ) {
        throw new ApifyRequestError(`Apify run status: ${last.status}`, {
          stage: "status",
          runId,
        });
      }
    }

    let items: T[] = [];
    if (last.defaultDatasetId) {
      const itemsResponse = await this.requestJson(
        "items",
        `${APIFY_BASE}/datasets/${last.defaultDatasetId}/items?token=${activeKey}&format=json`,
        { signal: opts.signal },
        runId,
      );
      if (!Array.isArray(itemsResponse.value)) {
        throw new ApifyRequestError(
          "Apify items fetch returned malformed data",
          { stage: "items", httpStatus: itemsResponse.httpStatus, runId },
        );
      }
      items = itemsResponse.value as T[];
    }
    if (opts.confirmFinalUsage) {
      // Never discard successful collection just because the billing confirmation
      // cannot fit its 10s settlement + 8s request within the original deadline.
      last.usageTotalUsd = deadline - Date.now() >= 18_000
        ? await this.confirmRunUsage(runId, activeKey, opts.signal)
        : undefined;
    }

    return {
      runId,
      items,
      computeUnits: last.computeUnits,
      usageTotalUsd: last.usageTotalUsd,
      status: "SUCCEEDED",
    };
  }

  private async confirmRunUsage(
    runId: string,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<number | undefined> {
    const cancellation = () => new ApifyRequestError(
      "Apify usage confirmation aborted by signal",
      { stage: "status", runId },
    );
    // Apify documents that the first terminal response can still have preliminary
    // costs. Re-read this same run after 10s; never start another paid run.
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(cancellation());
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, 10_000);
      signal?.addEventListener("abort", onAbort, { once: true });
      if (signal?.aborted) onAbort();
    });

    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      if (signal?.aborted) throw cancellation();
      const response = await this.requestJson(
        "status",
        `${APIFY_BASE}/actor-runs/${encodeURIComponent(runId)}?token=${encodeURIComponent(apiKey)}`,
        { signal: controller.signal, cache: "no-store" },
        runId,
      );
      if (signal?.aborted) throw cancellation();
      if (controller.signal.aborted) return undefined;
      const data = isRecord(response.value) ? response.value.data : undefined;
      if (
        !isRecord(data) || data.id !== runId || data.status !== "SUCCEEDED" ||
        typeof data.usageTotalUsd !== "number" || !Number.isFinite(data.usageTotalUsd) ||
        data.usageTotalUsd < 0
      ) return undefined;
      return data.usageTotalUsd;
    } catch {
      if (signal?.aborted) throw cancellation();
      // A billing read failure must not discard the successfully collected data.
      return undefined;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  private async startActor(
    actorId: string,
    input: unknown,
    apiKey: string,
    opts: ApifyRunOpts,
  ): Promise<{ data: { id: string; status: string } }> {
    const startUrl = new URL(
      `${APIFY_BASE}/acts/${encodeURIComponent(actorId)}/runs`,
    );
    startUrl.searchParams.set("token", apiKey);
    if (opts.build) startUrl.searchParams.set("build", opts.build);
    if (opts.maxTotalChargeUsd !== undefined) {
      startUrl.searchParams.set(
        "maxTotalChargeUsd",
        String(opts.maxTotalChargeUsd),
      );
    }
    const startResponse = await this.requestJson(
      "start",
      startUrl.toString(),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: opts.signal,
      },
    );
    if (
      !isRecord(startResponse.value) ||
      !isRecord(startResponse.value.data) ||
      typeof startResponse.value.data.id !== "string" ||
      !startResponse.value.data.id ||
      typeof startResponse.value.data.status !== "string"
    ) {
      throw new ApifyRequestError(
        "Apify actor start returned malformed data",
        { stage: "start", httpStatus: startResponse.httpStatus },
      );
    }
    return {
      data: {
        id: startResponse.value.data.id,
        status: startResponse.value.data.status,
      },
    };
  }

  async fetchDatasetItems<T = unknown>(
    datasetUrl: string,
    opts: ApifyDatasetOpts,
  ): Promise<T[]> {
    if (!Number.isInteger(opts.limit) || opts.limit < 1 || opts.limit > 100) {
      throw new Error("Apify dataset limit must be an integer between 1 and 100");
    }

    let parsed: URL;
    try {
      parsed = new URL(datasetUrl);
    } catch {
      throw new Error("Apify dataset URL is invalid");
    }
    if (
      parsed.protocol !== "https:" ||
      parsed.hostname !== "api.apify.com" ||
      !/^\/v2\/datasets\/[^/]+\/items\/?$/.test(parsed.pathname)
    ) {
      throw new Error("Apify dataset URL is not allowed");
    }
    parsed.searchParams.set("limit", String(opts.limit));
    parsed.searchParams.set("clean", "true");

    const attempts = [undefined, this.apiKey, this.fallbackApiKey].filter(
      (apiKey, index, values) => values.indexOf(apiKey) === index,
    );
    let lastStatus: number | undefined;
    for (const [attemptIndex, apiKey] of attempts.entries()) {
      if (apiKey === this.apiKey && parsed.searchParams.get("token") === apiKey) {
        continue;
      }
      const url = new URL(parsed);
      if (apiKey) url.searchParams.set("token", apiKey);
      let response: Response;
      try {
        response = await fetch(url.toString(), { signal: opts.signal });
      } catch {
        throw new ApifyRequestError("Apify items fetch failed", {
          stage: "items",
        });
      }
      lastStatus = response.status;
      if (!response.ok) {
        if (
          (response.status === 401 || response.status === 403) &&
          attemptIndex < attempts.length - 1
        ) {
          continue;
        }
        throw new ApifyRequestError(
          `Apify items fetch failed (${response.status})`,
          { stage: "items", httpStatus: response.status },
        );
      }
      let value: unknown;
      try {
        value = await response.json();
      } catch {
        throw new ApifyRequestError("Apify items fetch returned invalid JSON", {
          stage: "items",
          httpStatus: response.status,
        });
      }
      if (!Array.isArray(value)) {
        throw new ApifyRequestError("Apify items fetch returned malformed data", {
          stage: "items",
          httpStatus: response.status,
        });
      }
      return value as T[];
    }

    throw new ApifyRequestError(
      `Apify items fetch failed (${lastStatus ?? 401})`,
      { stage: "items", httpStatus: lastStatus },
    );
  }

  private async requestJson(
    stage: ApifyRequestFailureContext["stage"],
    url: string,
    init: RequestInit,
    runId?: string,
  ): Promise<{ value: unknown; httpStatus: number }> {
    const prefix = requestFailurePrefix(stage);
    let response: Response;
    try {
      if (init.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      response = await withAbort(fetch(url, init), init.signal);
    } catch {
      throw new ApifyRequestError(`${prefix} failed`, { stage, runId });
    }

    if (!response.ok) {
      const retryableWithFallback =
        stage === "start" && START_FALLBACK_STATUSES.has(response.status);
      throw new ApifyRequestError(
        `${prefix} failed (${response.status})`,
        { stage, httpStatus: response.status, runId },
        { retryableWithFallback },
      );
    }

    try {
      return {
        value: await withAbort(response.json(), init.signal),
        httpStatus: response.status,
      };
    } catch {
      throw new ApifyRequestError(
        `${prefix} returned invalid JSON`,
        { stage, httpStatus: response.status, runId },
      );
    }
  }
}
