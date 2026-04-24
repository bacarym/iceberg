import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApifyClient } from "./apify-client";

describe("ApifyClient", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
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
    expect(fetchMock).toHaveBeenCalledTimes(4);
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
  });
});
