import { describe, it, expect, vi, beforeEach } from "vitest";
import { generatePlan } from "./planner";

describe("planner", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini";
    process.env.GEMINI_MODEL = "gemini-2.0-flash";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  function mockGeminiResponse(text: string) {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text }] } }],
        }),
        { status: 200 },
      ),
    );
  }

  it("produces a valid ResearchRun draft with agents from catalog", async () => {
    mockGeminiResponse(
      JSON.stringify({
        selected: [
          { agentDefId: "reddit-complaints", query: "Ledger problems firmware", focus: "firmware bug complaints" },
          { agentDefId: "generic-web", query: "Ledger review 2024 issues", focus: "third-party reviews" },
        ],
      }),
    );

    const run = await generatePlan({
      projectId: "p1",
      topic: "Ledger hardware wallet problems",
      mode: "quick",
    });

    expect(run.status).toBe("draft");
    expect(run.agents).toHaveLength(2);
    expect(run.agents[0].agentDefId).toBe("reddit-complaints");
    expect(run.agents[0].sourceId).toBe("apify-reddit");
    expect(run.estimatedCostUsd).toBeGreaterThan(0);
  });

  it("maps unknown agentDefId to generic-web", async () => {
    mockGeminiResponse(
      JSON.stringify({
        selected: [{ agentDefId: "nonexistent-agent", query: "x", focus: "y" }],
      }),
    );

    const run = await generatePlan({ projectId: "p1", topic: "whatever", mode: "quick" });

    expect(run.agents).toHaveLength(1);
    expect(run.agents[0].agentDefId).toBe("generic-web");
  });

  it("falls back to default agents when Gemini returns invalid JSON", async () => {
    mockGeminiResponse("not json at all");

    const run = await generatePlan({ projectId: "p1", topic: "whatever", mode: "quick" });

    expect(run.agents.length).toBeGreaterThan(0);
    expect(run.agents.map((a) => a.agentDefId)).toContain("generic-web");
  });
});
