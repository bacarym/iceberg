import { describe, it, expect, vi, beforeEach } from "vitest";
import { synthesize, analyzeAgent } from "./synthesizer";
import type { PlannedAgent, ResearchRun, SourceItem } from "@/types";

describe("synthesizer", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini";
    process.env.GEMINI_MODEL = "gemini-2.0-flash";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  function mockGeminiJson(obj: unknown) {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }],
        }),
        { status: 200 },
      ),
    );
  }

  it("analyzeAgent returns structured analysis for a few items", async () => {
    mockGeminiJson({
      keyProblems: ["Firmware bugs"],
      userQuotes: [{ text: "bricked", url: "u1" }],
      patterns: ["frequent support delays"],
      intensity: 7,
      summary: "Users report widespread bricking after firmware updates",
    });

    const agent: PlannedAgent = {
      id: "ag1",
      agentDefId: "reddit-complaints",
      name: "Reddit",
      emoji: "😤",
      sourceId: "apify-reddit",
      query: "Ledger problems",
      focus: "complaints",
      status: "running",
      addedAt: new Date().toISOString(),
    };
    const items: SourceItem[] = [
      {
        title: "bricked",
        url: "u1",
        content: "bricked after update",
        domain: "reddit.com",
        sourceId: "apify-reddit",
      },
    ];

    const res = await analyzeAgent(agent, items);
    expect(res?.intensity).toBe(7);
    expect(res?.keyProblems).toContain("Firmware bugs");
  });

  it("synthesize returns ResearchReport with topProblems", async () => {
    mockGeminiJson({
      title: "Ledger Complaints Report",
      insights: ["Users hate firmware updates"],
      topProblems: [
        {
          problem: "Firmware updates brick the device",
          intensity: 8,
          mentions: 12,
          evidence: "Multiple threads across 2024",
          quote: "bricked after 1 week",
          citedAgentIds: ["ag1"],
          citedUrls: ["u1"],
        },
      ],
    });

    const run: ResearchRun = {
      id: "r1",
      projectId: "p1",
      topic: "Ledger",
      mode: "quick",
      status: "running",
      agents: [
        {
          id: "ag1",
          agentDefId: "reddit-complaints",
          name: "Reddit",
          emoji: "😤",
          sourceId: "apify-reddit",
          query: "Ledger problems",
          focus: "complaints",
          status: "done",
          addedAt: new Date().toISOString(),
          result: {
            itemsCount: 1,
            durationMs: 100,
            costEstimateUsd: 0.05,
            items: [
              {
                title: "bricked",
                url: "u1",
                content: "bricked",
                domain: "reddit.com",
                sourceId: "apify-reddit",
              },
            ],
            analysis: {
              keyProblems: ["Firmware bugs"],
              userQuotes: [{ text: "bricked", url: "u1" }],
              patterns: [],
              intensity: 7,
              summary: "firmware bugs reported",
            },
          },
        },
      ],
      estimatedCostUsd: 0.05,
      createdAt: new Date().toISOString(),
    };

    const report = await synthesize(run);
    expect(report.title).toBe("Ledger Complaints Report");
    expect(report.topProblems).toHaveLength(1);
    expect(report.topProblems[0].citedAgentIds).toEqual(["ag1"]);
    expect(report.stats.totalSources).toBe(1);
  });
});
