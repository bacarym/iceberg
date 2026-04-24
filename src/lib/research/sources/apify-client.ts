export interface ApifyRunOpts {
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface ApifyRunResult<T = unknown> {
  runId: string;
  items: T[];
  computeUnits: number;
  status: "SUCCEEDED" | "FAILED" | "ABORTED" | "TIMED-OUT";
}

const APIFY_BASE = "https://api.apify.com/v2";

export class ApifyClient {
  constructor(private apiKey: string) {
    if (!apiKey) {
      throw new Error("ApifyClient: apiKey is required");
    }
  }

  async runActor<T = unknown>(
    actorId: string,
    input: unknown,
    opts: ApifyRunOpts = {},
  ): Promise<ApifyRunResult<T>> {
    const pollIntervalMs = opts.pollIntervalMs ?? 2000;
    const timeoutMs = opts.timeoutMs ?? 3 * 60 * 1000;
    const deadline = Date.now() + timeoutMs;

    const startRes = await fetch(
      `${APIFY_BASE}/acts/${encodeURIComponent(actorId)}/runs?token=${this.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: opts.signal,
      },
    );
    if (!startRes.ok) {
      throw new Error(
        `Apify actor start failed (${startRes.status}): ${await startRes.text()}`,
      );
    }
    const startJson = (await startRes.json()) as {
      data: { id: string; status: string };
    };
    const runId = startJson.data.id;

    let last: {
      status: string;
      computeUnits: number;
      defaultDatasetId?: string;
    } = { status: startJson.data.status, computeUnits: 0 };

    while (true) {
      if (opts.signal?.aborted) {
        throw new Error("Apify run aborted by signal");
      }
      if (Date.now() > deadline) {
        throw new Error(`Apify run ${runId} timed out after ${timeoutMs}ms`);
      }

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, pollIntervalMs);
        opts.signal?.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(new Error("Apify run aborted by signal"));
          },
          { once: true },
        );
      });

      const statusRes = await fetch(
        `${APIFY_BASE}/actor-runs/${runId}?token=${this.apiKey}`,
        { signal: opts.signal },
      );
      if (!statusRes.ok) {
        throw new Error(
          `Apify status fetch failed (${statusRes.status}): ${await statusRes.text()}`,
        );
      }
      const statusJson = (await statusRes.json()) as {
        data: {
          status: string;
          stats?: { computeUnits?: number };
          defaultDatasetId?: string;
        };
      };
      last = {
        status: statusJson.data.status,
        computeUnits: statusJson.data.stats?.computeUnits ?? 0,
        defaultDatasetId: statusJson.data.defaultDatasetId,
      };

      if (last.status === "SUCCEEDED") break;
      if (
        last.status === "FAILED" ||
        last.status === "ABORTED" ||
        last.status === "TIMED-OUT"
      ) {
        throw new Error(`Apify run ${runId} status: ${last.status}`);
      }
    }

    if (!last.defaultDatasetId) {
      return {
        runId,
        items: [],
        computeUnits: last.computeUnits,
        status: last.status as ApifyRunResult["status"],
      };
    }
    const itemsRes = await fetch(
      `${APIFY_BASE}/datasets/${last.defaultDatasetId}/items?token=${this.apiKey}&format=json`,
      { signal: opts.signal },
    );
    if (!itemsRes.ok) {
      throw new Error(
        `Apify items fetch failed (${itemsRes.status}): ${await itemsRes.text()}`,
      );
    }
    const items = (await itemsRes.json()) as T[];

    return {
      runId,
      items,
      computeUnits: last.computeUnits,
      status: "SUCCEEDED",
    };
  }
}
