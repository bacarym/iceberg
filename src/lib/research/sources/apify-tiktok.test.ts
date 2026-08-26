import { describe, expect, it, vi } from "vitest";
import { createCatalogTikTokQueryPlan } from "../tiktok-query-plan";
import { createApifyTikTokSource } from "./apify-tiktok";

function rawVideo(
  id: string,
  author: string,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    text: `Video ${id}`,
    createTimeISO: "2026-08-18T12:00:00.000Z",
    isAd: false,
    authorMeta: {
      id: author,
      name: author,
      privateAccount: false,
    },
    webVideoUrl: `https://www.tiktok.com/@${author}/video/${id}`,
    diggCount: 1_200,
    shareCount: 200,
    playCount: 20_000,
    collectCount: 300,
    commentCount: 50,
    ...overrides,
  };
}

function profilePosts(author: string) {
  return Array.from({ length: 6 }, (_, index) =>
    rawVideo(`${author}-baseline-${index}`, author, {
      playCount: (index + 1) * 1_000,
    }),
  );
}

describe("Apify TikTok source", () => {
  it("runs four bounded passes and returns deterministic native facts", async () => {
    const runActor = vi.fn().mockImplementation(
      async (
        _actorId: string,
        input: Record<string, unknown>,
        opts: { maxTotalChargeUsd?: number },
      ) => {
        if (input.videoSearchSorting === "LATEST") {
          return {
            items: [
              rawVideo("1", "a", { input: "budgeting apps problems frustrations" }),
              rawVideo("2", "b", { input: "I wish there was budgeting apps" }),
              rawVideo("3", "c", { input: "budgeting apps workaround alternative" }),
            ],
            computeUnits: 0,
            usageTotalUsd: 0.1,
            status: "SUCCEEDED",
            runId: "recent",
          };
        }
        if (input.videoSearchSorting === "MOST_LIKED") {
          return {
            items: [rawVideo("1", "a"), rawVideo("4", "d")],
            computeUnits: 0,
            usageTotalUsd: 0.1,
            status: "SUCCEEDED",
            runId: "durable",
          };
        }
        if (Array.isArray(input.postURLs)) {
          return {
            items: (input.postURLs as string[]).map((url, index) =>
              rawVideo(`comment-${index}`, `comment-${index}`, {
                webVideoUrl: url,
                commentsDatasetURL: `https://api.apify.com/v2/datasets/comments-${index}/items?signature=signed`,
              }),
            ),
            computeUnits: 0,
            usageTotalUsd: 0.1,
            status: "SUCCEEDED",
            runId: "comments",
          };
        }
        expect(opts.maxTotalChargeUsd).toBe(0.75);
        return {
          items: (input.profiles as string[]).flatMap(profilePosts),
          computeUnits: 0,
          usageTotalUsd: 0.1,
          status: "SUCCEEDED",
          runId: "profiles",
        };
      },
    );
    const fetchDatasetItems = vi.fn().mockImplementation(
      async (url: string) => [
        {
          videoWebUrl: url.includes("comments-0")
            ? "https://www.tiktok.com/@a/video/1"
            : "https://www.tiktok.com/@b/video/2",
          text: "I would pay for this.",
          diggCount: 4,
          replyCommentTotal: 1,
          uniqueId: "commenter",
        },
      ],
    );
    const source = createApifyTikTokSource({
      actorId: "clockworks/tiktok-scraper",
      actorBuild: "0.0.596",
      client: { runActor, fetchDatasetItems },
    });

    const result = await source.fetch({
      query: "budgeting apps",
      maxItems: 20,
      tiktokQueryPlan: createCatalogTikTokQueryPlan("budgeting apps"),
    });

    expect(runActor).toHaveBeenCalledTimes(4);
    expect(
      runActor.mock.calls.map((call) => call[2].maxTotalChargeUsd),
    ).toEqual([1.5, 1.5, 1.25, 0.75]);
    expect(runActor.mock.calls.every((call) => call[2].build === "0.0.596")).toBe(
      true,
    );
    expect(result.costUsd).toBeCloseTo(0.4);
    expect(result.items).toHaveLength(4);
    expect(result.tiktokSignalFacts).toMatchObject({
      nativeMetricsAvailable: true,
      videosObserved: 4,
      independentCreators: 4,
      partial: false,
    });
    expect(fetchDatasetItems).toHaveBeenCalled();
  });

  it("keeps one usable discovery pass and marks enrichment as partial", async () => {
    const runActor = vi
      .fn()
      .mockRejectedValueOnce(new Error("recent failed"))
      .mockResolvedValueOnce({
        items: [rawVideo("1", "a"), rawVideo("2", "b"), rawVideo("3", "c")],
        computeUnits: 0,
        status: "SUCCEEDED",
        runId: "durable",
      })
      .mockRejectedValueOnce(new Error("comments failed"))
      .mockRejectedValueOnce(new Error("profiles failed"));
    const source = createApifyTikTokSource({
      client: { runActor, fetchDatasetItems: vi.fn() },
    });

    const result = await source.fetch({
      query: "budgeting apps",
      maxItems: 20,
      tiktokQueryPlan: createCatalogTikTokQueryPlan("budgeting apps"),
    });

    expect(result.items).toHaveLength(3);
    expect(result.tiktokSignalFacts?.partial).toBe(true);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("recent discovery failed"),
        expect.stringContaining("comment enrichment failed"),
        expect.stringContaining("creator baseline failed"),
      ]),
    );
  });

  it("fails only when both discovery passes produce no usable videos", async () => {
    const runActor = vi
      .fn()
      .mockRejectedValueOnce(new Error("recent failed"))
      .mockResolvedValueOnce({
        items: [{ errorCode: "SEARCH_QUERY_NOT_FOUND" }],
        computeUnits: 0,
        status: "SUCCEEDED",
        runId: "durable",
      });
    const source = createApifyTikTokSource({
      client: { runActor, fetchDatasetItems: vi.fn() },
    });

    const error = await source
      .fetch({
        query: "budgeting apps",
        maxItems: 20,
        tiktokQueryPlan: createCatalogTikTokQueryPlan("budgeting apps"),
      })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      message: expect.stringContaining("no usable videos"),
      costUsd: 3,
    });
    expect(runActor).toHaveBeenCalledTimes(2);
  });

  it("rejects tampered query plans before starting paid work", async () => {
    const runActor = vi.fn();
    const plan = createCatalogTikTokQueryPlan("budgeting apps");
    plan.queries[0].recent.sort = "MOST_LIKED" as "LATEST";
    const source = createApifyTikTokSource({
      client: { runActor, fetchDatasetItems: vi.fn() },
    });

    await expect(
      source.fetch({
        query: "budgeting apps",
        maxItems: 20,
        tiktokQueryPlan: plan,
      }),
    ).rejects.toThrow("complete five-query plan");
    expect(runActor).not.toHaveBeenCalled();
  });

  it("does not schedule enrichment after cancellation", async () => {
    const controller = new AbortController();
    const runActor = vi.fn().mockImplementationOnce(async () => {
      controller.abort();
      return {
        items: [rawVideo("1", "a")],
        computeUnits: 0,
        status: "SUCCEEDED",
        runId: "recent",
      };
    });
    const source = createApifyTikTokSource({
      client: { runActor, fetchDatasetItems: vi.fn() },
    });

    const error = await source
      .fetch({
        query: "budgeting apps",
        maxItems: 20,
        signal: controller.signal,
        tiktokQueryPlan: createCatalogTikTokQueryPlan("budgeting apps"),
      })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      message: expect.stringMatching(/aborted/i),
      costUsd: 1.5,
    });
    expect(runActor).toHaveBeenCalledTimes(1);
  });
});
