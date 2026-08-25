import { describe, expect, it } from "vitest";
import { resolveSourceId, sourceResultNoun } from "@/components/ui/source-icon";
import {
  applySourceProgress,
  buildResearchProgress,
  clampMaxSources,
  countFoundResults,
  themeStatusFromSources,
  type ThemeAgentCard,
} from "./research-theme-board";

describe("clampMaxSources", () => {
  it("keeps values inside 1 and 1000", () => {
    expect(clampMaxSources(0)).toBe(1);
    expect(clampMaxSources(40)).toBe(40);
    expect(clampMaxSources(1000)).toBe(1000);
    expect(clampMaxSources(1001)).toBe(1000);
  });
});

describe("source icons", () => {
  it("maps playground aliases to catalog sources", () => {
    expect(resolveSourceId("reddit")).toBe("apify-reddit");
    expect(resolveSourceId("x")).toBe("apify-twitter");
    expect(resolveSourceId("web")).toBe("tavily");
  });

  it("names the kind of result each source collects", () => {
    expect(sourceResultNoun("apify-reddit")).toBe("posts");
    expect(sourceResultNoun("apify-youtube")).toBe("videos");
    expect(sourceResultNoun("tavily")).toBe("pages");
  });
});

const THEMES: ThemeAgentCard[] = [
  {
    id: "ghosting",
    title: "Ghosting",
    status: "ready",
    sources: [
      { id: "apify-reddit", label: "Reddit", maxItems: 40, status: "ready" },
      { id: "apify-twitter", label: "X", maxItems: 80, status: "ready" },
    ],
  },
];

describe("theme progress", () => {
  it("keeps a theme ready until a source starts", () => {
    expect(themeStatusFromSources(THEMES[0].sources)).toBe("ready");
  });

  it("marks a theme running when one source is still going", () => {
    const next = applySourceProgress(THEMES, {
      themeId: "ghosting",
      sourceId: "apify-reddit",
      status: "running",
      found: 12,
    });
    expect(next[0].status).toBe("running");
    expect(next[0].sources[0].found).toBe(12);
    expect(themeStatusFromSources(next[0].sources)).toBe("running");
  });

  it("completes a theme only after every source finishes", () => {
    const redditDone = applySourceProgress(THEMES, {
      themeId: "ghosting",
      sourceId: "apify-reddit",
      status: "completed",
      found: 29,
    });
    expect(redditDone[0].status).toBe("running");
    const allDone = applySourceProgress(redditDone, {
      themeId: "ghosting",
      sourceId: "apify-twitter",
      status: "completed",
      found: 58,
    });
    expect(allDone[0].status).toBe("completed");
    expect(countFoundResults(allDone)).toBe(87);
  });

  it("walks each source through collecting then done", () => {
    const events = buildResearchProgress(THEMES);
    expect(events).toHaveLength(6);
    expect(events[0]).toMatchObject({
      sourceId: "apify-reddit",
      status: "running",
      found: 0,
    });
    expect(events.at(-1)).toMatchObject({
      sourceId: "apify-twitter",
      status: "completed",
    });
  });
});
