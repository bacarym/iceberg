import { describe, expect, it } from "vitest";
import {
  buildTikTokSignalFacts,
  dedupeTikTokVideos,
  likeToViewBand,
  median,
  normalizeTikTokComment,
  normalizeTikTokVideo,
  type TikTokVideo,
} from "./tiktok-signal-engine";

function video(
  id: string,
  author: string,
  overrides: Partial<TikTokVideo> = {},
): TikTokVideo {
  return {
    id,
    url: `https://www.tiktok.com/@${author}/video/${id}`,
    text: `Video ${id}`,
    authorId: author,
    authorName: author,
    createdAt: "2026-08-15T12:00:00.000Z",
    views: 20_000,
    likes: 1_200,
    shares: 200,
    saves: 300,
    commentsCount: 50,
    hashtags: ["research"],
    isAd: false,
    queryLanes: ["pain"],
    passes: ["recent"],
    ...overrides,
  };
}

describe("TikTok signal engine", () => {
  it("normalizes current Clockworks video rows and rejects private/error rows", () => {
    const normalized = normalizeTikTokVideo({
      id: "7534061113365859586",
      text: "A useful caption",
      authorMeta: {
        id: "author-1",
        name: "creator",
        privateAccount: false,
      },
      diggCount: 5344,
      shareCount: 701,
      playCount: 55700,
      commentCount: 24,
      collectCount: 291,
      createTimeISO: "2026-08-02T18:45:03.000Z",
      webVideoUrl:
        "https://www.tiktok.com/@creator/video/7534061113365859586",
    });

    expect(normalized).toMatchObject({
      id: "7534061113365859586",
      authorName: "creator",
      views: 55700,
      likes: 5344,
      saves: 291,
    });
    expect(
      normalizeTikTokVideo({
        id: "private",
        webVideoUrl: "https://www.tiktok.com/@private/video/private",
        authorMeta: { id: "p", name: "private", privateAccount: true },
      }),
    ).toBeNull();
    expect(normalizeTikTokVideo({ errorCode: "PROFILE_PRIVATE" })).toBeNull();
  });

  it("supports dotted author fields and bounds untrusted text", () => {
    const normalized = normalizeTikTokVideo({
      id: "1",
      "authorMeta.id": "author-1",
      "authorMeta.name": "creator",
      "authorMeta.privateAccount": false,
      text: "x".repeat(5000),
      playCount: 10,
      webVideoUrl: "https://www.tiktok.com/@creator/video/1",
    });

    expect(normalized?.authorName).toBe("creator");
    expect(normalized?.text).toHaveLength(4000);
  });

  it("ignores an out-of-range numeric timestamp without dropping the video", () => {
    const normalized = normalizeTikTokVideo({
      id: "1",
      authorMeta: { id: "author-1", name: "creator" },
      createTime: Number.MAX_VALUE,
      playCount: 10,
      webVideoUrl: "https://www.tiktok.com/@creator/video/1",
    });

    expect(normalized?.createdAt).toBeUndefined();
    expect(normalized?.id).toBe("1");
  });

  it("normalizes comments with a bounded fallback video URL", () => {
    const comment = normalizeTikTokComment(
      {
        text: "I need this product",
        diggCount: 42,
        replyCommentTotal: 3,
        uniqueId: "commenter",
      },
      "https://www.tiktok.com/@creator/video/1",
    );

    expect(comment).toMatchObject({
      text: "I need this product",
      likes: 42,
      replies: 3,
      author: "commenter",
    });
  });

  it("deduplicates by video ID while merging query and pass provenance", () => {
    const merged = dedupeTikTokVideos([
      video("1", "a", { queryLanes: ["pain"], passes: ["recent"], views: 10 }),
      video("1", "a", {
        queryLanes: ["desire"],
        passes: ["durable"],
        views: 20,
      }),
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0].views).toBe(20);
    expect(merged[0].queryLanes).toEqual(["pain", "desire"]);
    expect(merged[0].passes).toEqual(["recent", "durable"]);
  });

  it.each([
    [100, 1000, "very-strong"],
    [50, 1000, "strong"],
    [30, 1000, "solid"],
    [3, 1000, "weak-moderate"],
    [2, 1000, "likely-amplified"],
    [1, 0, "unknown"],
  ])("classifies exact likes-to-views boundaries", (likes, views, expected) => {
    expect(likeToViewBand(likes, views)).toBe(expected);
  });

  it("requires six valid posts before calculating a creator median", () => {
    expect(median([1, 2, 3, 4, 5])).toBeNull();
    expect(median([1, 2, 3, 4, 5, 6])).toBe(3.5);
  });

  it("never upgrades one viral video beyond insufficient", () => {
    const facts = buildTikTokSignalFacts({
      videos: [
        video("viral", "a", {
          views: 5_000_000,
          likes: 1_000_000,
          creatorMedianViews: 1_000,
        }),
      ],
      comments: [],
      partial: false,
      now: new Date("2026-08-21T12:00:00.000Z"),
    });

    expect(facts.evidenceLevel).toBe("insufficient");
  });

  it("detects an emerging signal across independent outperforming creators", () => {
    const facts = buildTikTokSignalFacts({
      videos: [
        video("1", "a", { creatorMedianViews: 2_000 }),
        video("2", "b", { creatorMedianViews: 3_000 }),
        video("3", "c", { creatorMedianViews: 20_000, likes: 700 }),
      ],
      comments: [],
      partial: false,
      now: new Date("2026-08-21T12:00:00.000Z"),
    });

    expect(facts.independentCreators).toBe(3);
    expect(facts.evidenceLevel).toBe("emerging");
  });

  it("requires distinct qualifying creators for an emerging signal", () => {
    const facts = buildTikTokSignalFacts({
      videos: [
        video("1", "a", { creatorMedianViews: 2_000 }),
        video("2", "a", { creatorMedianViews: 2_000 }),
        video("3", "b", { views: 500, likes: 5 }),
        video("4", "c", { views: 500, likes: 5 }),
      ],
      comments: [],
      partial: false,
      now: new Date("2026-08-21T12:00:00.000Z"),
    });

    expect(facts.independentCreators).toBe(3);
    expect(facts.evidenceLevel).toBe("insufficient");
  });

  it("does not qualify future or missing dates as recent or durable evidence", () => {
    const facts = buildTikTokSignalFacts({
      videos: [
        video("1", "a", { createdAt: "2027-01-01T00:00:00.000Z" }),
        video("2", "b", { createdAt: undefined, passes: ["durable"] }),
        video("3", "c", { createdAt: undefined, passes: ["durable"] }),
      ],
      comments: [],
      partial: false,
      now: new Date("2026-08-21T12:00:00.000Z"),
    });

    expect(facts.evidenceLevel).toBe("insufficient");
  });

  it("marks durable winners with no recent baseline performance as declining", () => {
    const durable = ["a", "b", "c"].map((author, index) =>
      video(`old-${index}`, author, {
        createdAt: "2026-05-01T12:00:00.000Z",
        passes: ["durable"],
        creatorMedianViews: 2_000,
      }),
    );
    const recent = ["a", "b", "c"].map((author, index) =>
      video(`new-${index}`, author, {
        views: 1_000,
        likes: 10,
        passes: ["recent"],
        creatorMedianViews: 2_000,
      }),
    );

    const facts = buildTikTokSignalFacts({
      videos: [...durable, ...recent],
      comments: [],
      partial: false,
      now: new Date("2026-08-21T12:00:00.000Z"),
    });

    expect(facts.evidenceLevel).toBe("declining");
  });

  it("preserves discovery facts when enrichment is partial", () => {
    const facts = buildTikTokSignalFacts({
      videos: [video("1", "a"), video("2", "b"), video("3", "c")],
      comments: [],
      partial: true,
      now: new Date("2026-08-21T12:00:00.000Z"),
    });

    expect(facts.partial).toBe(true);
    expect(facts.videosObserved).toBe(3);
    expect(facts.commentsObserved).toBe(0);
  });
});
