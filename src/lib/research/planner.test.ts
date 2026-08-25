import { describe, it, expect, vi, beforeEach } from "vitest";
import { generatePlan } from "./planner";

describe("planner", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini";
    process.env.GEMINI_MODEL = "gemini-2.0-flash";
    process.env.OPENAI_API_KEY = "test-openai";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  function mockGeminiResponse(text: string) {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text }] },
                finishReason: "STOP",
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
  }

  function mockOpenAiResponse(text: string) {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        Response.json({
          status: "completed",
          output_text: text,
          output: [
            {
              type: "message",
              content: [{ type: "output_text", text }],
            },
          ],
        }),
      ),
    );
  }

  function webTheme(id = "web", title = "Broader web evidence") {
    return {
      id,
      title,
      focus: title,
      sources: [
        {
          agentDefId: "generic-web",
          query: "creator workflow complaints",
          focus: "repeated workflow pain",
          maxItems: 10,
          tiktokQueries: null,
        },
      ],
    };
  }

  function hnTheme() {
    return {
      id: "hn",
      title: "Hacker News threads",
      focus: "Forum debate",
      sources: [
        {
          agentDefId: "hn-discussions",
          query: "budgeting apps",
          focus: "HN debate",
          maxItems: 15,
          tiktokQueries: null,
        },
      ],
    };
  }

  it("produces a themed ResearchRun draft with catalog sources and maxItems", async () => {
    mockGeminiResponse(
      JSON.stringify({
        themes: [
          {
            id: "firmware",
            title: "Firmware pain",
            focus: "People stuck on firmware bugs",
            sources: [
              {
                agentDefId: "reddit-complaints",
                query: "Ledger problems firmware",
                focus: "firmware bug complaints",
                maxItems: 40,
                tiktokQueries: null,
              },
            ],
          },
          {
            id: "reviews",
            title: "Third-party reviews",
            focus: "Independent write-ups",
            sources: [
              {
                agentDefId: "generic-web",
                query: "Ledger review 2024 issues",
                focus: "third-party reviews",
                maxItems: 15,
                tiktokQueries: null,
              },
            ],
          },
        ],
      }),
    );

    const run = await generatePlan({
      projectId: "p1",
      topic: "Ledger hardware wallet problems",
      mode: "quick",
      modelId: "gemini-3.5-flash",
    });

    expect(run.status).toBe("draft");
    expect(run.modelId).toBe("gemini-3.5-flash");
    expect(run.agents).toHaveLength(2);
    expect(run.agents[0].agentDefId).toBe("reddit-complaints");
    expect(run.agents[0].sourceId).toBe("apify-reddit");
    expect(run.agents[0].themeId).toBe("firmware");
    expect(run.agents[0].themeTitle).toBe("Firmware pain");
    expect(run.agents[0].sourceParamsOverride?.maxItems).toBe(40);
    expect(run.agents[1].themeId).toBe("reviews");
    expect(run.agents[1].sourceParamsOverride?.maxItems).toBe(15);
    expect(run.estimatedCostUsd).toBeGreaterThan(0);
    expect(fetchMock.mock.calls[0][0]).toContain("gemini-3.5-flash");
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(request.contents[0].parts[0].text).not.toContain(
      'id: "tiktok-signal-intelligence"',
    );
  });

  it("clamps a source maxItems of 1001 down to 1000", async () => {
    mockGeminiResponse(
      JSON.stringify({
        themes: [
          {
            id: "firmware",
            title: "Firmware pain",
            focus: "bugs",
            sources: [
              {
                agentDefId: "reddit-complaints",
                query: "Ledger problems",
                focus: "complaints",
                maxItems: 1001,
                tiktokQueries: null,
              },
            ],
          },
          webTheme(),
        ],
      }),
    );

    const run = await generatePlan({
      projectId: "p1",
      topic: "Ledger",
      mode: "quick",
      modelId: "gemini-3.5-flash",
    });

    expect(run.agents[0].sourceParamsOverride?.maxItems).toBe(1000);
  });

  it("persists an explicitly selected Luna model on the draft", async () => {
    mockOpenAiResponse(
      JSON.stringify({
        themes: [webTheme(), hnTheme()],
      }),
    );

    const run = await generatePlan({
      projectId: "p1",
      topic: "creator workflows",
      mode: "deep",
      modelId: "gpt-5.6-luna",
    });

    expect(run.modelId).toBe("gpt-5.6-luna");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: "gpt-5.6-luna",
    });
  });

  it("defaults a direct legacy planner call without modelId to Luna", async () => {
    mockOpenAiResponse(
      JSON.stringify({
        themes: [webTheme(), hnTheme()],
      }),
    );

    const params = {
      projectId: "p1",
      topic: "creator workflows",
      mode: "deep",
    } as Parameters<typeof generatePlan>[0];
    const run = await generatePlan(params);

    expect(run.modelId).toBe("gpt-5.6-luna");
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.openai.com/v1/responses",
    );
  });

  it("rejects an explicit invalid planner model before fetch", async () => {
    await expect(
      generatePlan({
        projectId: "p1",
        topic: "creator workflows",
        mode: "deep",
        modelId: null as never,
      }),
    ).rejects.toThrow("Unsupported app model");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a stable five-lane query plan for TikTok in deep mode", async () => {
    mockGeminiResponse(
      JSON.stringify({
        themes: [
          {
            id: "tiktok",
            title: "TikTok attention",
            focus: "Repeated creator signals",
            sources: [
              {
                agentDefId: "tiktok-signal-intelligence",
                query: "applications budget tiktok",
                focus: "Détecter les signaux d'intérêt pour les apps de budget",
                maxItems: 100,
                tiktokQueries: [
              { lane: "pain", text: "problème budget application", language: "fr" },
              { lane: "desire", text: "je voudrais une app budget", language: "fr" },
              {
                lane: "workaround",
                text: "comment gérer son budget sans app",
                language: "fr",
              },
              {
                lane: "purchase-intent",
                text: "meilleure app budget payante",
                language: "fr",
              },
              {
                lane: "contradiction",
                text: "app budget inutile arnaque",
                language: "fr",
              },
                ],
              },
            ],
          },
          hnTheme(),
        ],
      }),
    );

    const run = await generatePlan({
      projectId: "p1",
      topic: "applications de budget",
      mode: "deep",
      modelId: "gemini-3.6-flash",
    });

    expect(run.agents[0].sourceId).toBe("apify-tiktok");
    expect(run.agents[0].tiktokQueryPlan?.queries).toHaveLength(5);
    expect(run.agents[0].tiktokQueryPlan?.queries[0]).toMatchObject({
      id: "tiktok-pain",
      lane: "pain",
      provenance: "llm",
      recent: { sort: "LATEST", window: "PAST_MONTH" },
    });
    expect(run.estimatedCostUsd).toBe(5);
  });

  it("rejects a TikTok plan with duplicate intent lanes", async () => {
    const duplicate = [
      { lane: "pain", text: "a", language: "fr" },
      { lane: "pain", text: "b", language: "fr" },
      { lane: "workaround", text: "c", language: "fr" },
      { lane: "purchase-intent", text: "d", language: "fr" },
      { lane: "contradiction", text: "e", language: "fr" },
    ];
    mockGeminiResponse(
      JSON.stringify({
        themes: [
          {
            id: "tiktok",
            title: "TikTok",
            focus: "signals",
            sources: [
              {
                agentDefId: "tiktok-signal-intelligence",
                query: "x",
                focus: "y",
                maxItems: 100,
                tiktokQueries: duplicate,
              },
            ],
          },
          hnTheme(),
        ],
      }),
    );

    await expect(
      generatePlan({
        projectId: "p1",
        topic: "whatever",
        mode: "deep",
        modelId: "gemini-3.6-flash",
      }),
    ).rejects.toThrow("invalid structured output");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects unknown agent ids instead of silently changing the source", async () => {
    mockGeminiResponse(
      JSON.stringify({
        themes: [
          {
            id: "bad",
            title: "Bad",
            focus: "bad",
            sources: [
              {
                agentDefId: "nonexistent-agent",
                query: "x",
                focus: "y",
                maxItems: 10,
                tiktokQueries: null,
              },
            ],
          },
          webTheme(),
        ],
      }),
    );

    await expect(
      generatePlan({
        projectId: "p1",
        topic: "whatever",
        mode: "quick",
        modelId: "gemini-3.6-flash",
      }),
    ).rejects.toThrow("invalid structured output");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("surfaces invalid provider output instead of silently changing the plan", async () => {
    mockGeminiResponse("not json at all");

    await expect(
      generatePlan({
        projectId: "p1",
        topic: "whatever",
        mode: "quick",
        modelId: "gemini-3.6-flash",
      }),
    ).rejects.toThrow("invalid structured output");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not fall back to another provider when Luna fails", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("provider unavailable", { status: 503 }),
    );

    await expect(
      generatePlan({
        projectId: "p1",
        topic: "creator workflows",
        mode: "deep",
        modelId: "gpt-5.6-luna",
      }),
    ).rejects.toMatchObject({ code: "provider" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.openai.com/v1/responses",
    );
  });
});
