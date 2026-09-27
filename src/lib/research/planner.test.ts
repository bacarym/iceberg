import { describe, it, expect, vi, beforeEach } from "vitest";
import { generatePlan } from "./planner";
import { createCatalogTikTokQueryPlan } from "./tiktok-query-plan";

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
          country: null,
          tiktokQueries: null,
        },
      ],
    };
  }

  function appTheme() {
    return {
      id: "hn",
      title: "App reviews",
      focus: "Recent app reviews",
      sources: [
        {
          agentDefId: "app-store-reviews",
          query: "budgeting apps",
          focus: "Missing app features",
          country: "FR",
          maxItems: 15,
          tiktokQueries: null,
        },
      ],
    };
  }

  it("accepts one useful collection method without forcing invented extra themes", async () => {
    mockOpenAiResponse(JSON.stringify({ themes: [webTheme("signals", "Signaux émergents")] }));
    const run = await generatePlan({
      projectId: "p1", topic: "Cherche des besoins émergents pour au moins cinq apps simples aux US",
      mode: "quick", allowedSources: ["tavily"], modelId: "gpt-5.6-luna",
    });
    expect(run.agents).toHaveLength(1);
    expect(run.agents[0].result).toBeUndefined();
    expect(run.status).toBe("draft");
  });

  it.each([undefined, true])("restricts planner methods to selected sources and persists fallback %s", async (allowWebFallback) => {
    const first = appTheme();
    const second = { ...appTheme(), id: "hn-second", title: "Second app theme" };
    mockOpenAiResponse(JSON.stringify({ themes: [first, second] }));

    const run = await generatePlan({
      projectId: "p1", topic: "creator workflows", mode: "quick",
      modelId: "gpt-5.6-luna", allowedSources: ["app-store"], allowWebFallback,
    });

    expect(run.allowedSources).toEqual(["app-store"]);
    expect(run.allowWebFallback).toBe(allowWebFallback ?? false);
    expect(run.agents.every((agent) => agent.sourceId === "app-store")).toBe(true);
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const prompt = request.input;
    expect(prompt).toContain('id: "app-store-reviews"');
    expect(prompt).not.toContain('"reddit-complaints"');
    expect(prompt).not.toContain('"generic-web"');
    expect(request.text.format.schema.properties.themes.items.properties.sources.items.properties.agentDefId.enum)
      .toEqual(["app-store-reviews", "app-store-competitors"]);
  });

  it.each([
    { allowedSources: [] },
    { allowedSources: ["hn-algolia"] },
    { allowedSources: ["apify-producthunt"] },
    { allowedSources: ["app-store", "app-store"] },
    { allowedSources: ["unknown"] },
    { allowedSources: null },
    { allowedSources: ["apify-tiktok"] },
    { allowedSources: ["app-store"], allowWebFallback: "yes" },
  ])("rejects invalid source selection before any model call: %j", async (selection) => {
    mockGeminiResponse(JSON.stringify({ themes: [webTheme(), appTheme()] }));
    await expect(generatePlan({
      projectId: "p1", topic: "creator workflows", mode: "quick",
      modelId: "gemini-3.5-flash", ...selection,
    } as Parameters<typeof generatePlan>[0])).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes the chosen country to both market sources and bounds their result count", async () => {
    const app = appTheme();
    const ads = { ...appTheme(), id: "ads", sources: [{ ...app.sources[0], agentDefId: "meta-ads-offers", maxItems: 500 }] };
    mockOpenAiResponse(JSON.stringify({ themes: [app, ads] }));
    const run = await generatePlan({ projectId: "p", topic: "Five simple apps in France", mode: "quick", modelId: "gpt-5.6-luna", allowedSources: ["app-store", "apify-meta-ads"] });
    expect(run.agents.map(agent => agent.sourceParamsOverride?.country)).toEqual(["FR", "FR"]);
    expect(run.agents[1].sourceParamsOverride?.maxItems).toBe(50);
  });

  it.each([null, "USA", "ZZ"])("rejects a market-source plan without a valid country: %s", async (country) => {
    const app = appTheme();
    const malformed = { ...app, sources: [{ ...app.sources[0], country }] };
    mockOpenAiResponse(JSON.stringify({ themes: [malformed, { ...appTheme(), id: "second" }] }));
    await expect(generatePlan({ projectId: "p", topic: "Apps in France", mode: "quick", modelId: "gpt-5.6-luna", allowedSources: ["app-store"] })).rejects.toThrow(/invalid structured output/i);
  });

  it("rejects a model plan that includes an unselected source", async () => {
    mockGeminiResponse(JSON.stringify({ themes: [webTheme(), appTheme()] }));
    await expect(generatePlan({
      projectId: "p1", topic: "creator workflows", mode: "quick",
      modelId: "gemini-3.5-flash", allowedSources: ["app-store"],
    })).rejects.toThrow();
  });

  it("reports selected sources omitted by the model instead of silently dropping them", async () => {
    mockGeminiResponse(JSON.stringify({ themes: [webTheme(), webTheme("web-2")] }));
    await expect(generatePlan({
      projectId: "p1", topic: "creator workflows", mode: "quick",
      modelId: "gemini-3.5-flash", allowedSources: ["app-store", "tavily"],
    })).rejects.toThrow(/selected sources.*app-store/i);
  });

  it("allows a TikTok-only selection through one theme with one bounded agent", async () => {
    mockGeminiResponse(JSON.stringify({ themes: [{
      id: "tiktok", title: "Creator signals", focus: "Emerging demand",
      sources: [{ agentDefId: "tiktok-signal-intelligence", query: "creator workflows",
        focus: "creator needs", maxItems: 100,
        country: null,
        tiktokQueries: createCatalogTikTokQueryPlan("creator workflows").queries.map(({ lane, text, language }) => ({ lane, text, language })),
      }],
    }] }));
    const run = await generatePlan({
      projectId: "p1", topic: "creator workflows", mode: "deep",
      modelId: "gemini-3.5-flash", allowedSources: ["apify-tiktok"],
    });
    expect(run.agents).toHaveLength(1);
    expect(run.agents[0].sourceId).toBe("apify-tiktok");
    const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const example = JSON.parse(request.contents[0].parts[0].text.split("Return STRICT JSON only, no prose, no markdown fences:\n")[1]);
    expect(example.themes[0].sources[0].tiktokQueries).toHaveLength(5);
  });

  it("rejects duplicated TikTok agents that cannot be launched within the existing run limit", async () => {
    const source = {
      agentDefId: "tiktok-signal-intelligence", query: "creator workflows", focus: "creator needs", maxItems: 100,
      country: null,
      tiktokQueries: createCatalogTikTokQueryPlan("creator workflows").queries.map(({ lane, text, language }) => ({ lane, text, language })),
    };
    mockGeminiResponse(JSON.stringify({ themes: [
      { id: "tiktok-1", title: "Creators", focus: "Needs", sources: [source] },
      { id: "tiktok-2", title: "Purchase signals", focus: "Intent", sources: [source] },
      appTheme(),
    ] }));
    await expect(generatePlan({
      projectId: "p1", topic: "creator workflows", mode: "deep",
      modelId: "gemini-3.5-flash", allowedSources: ["apify-tiktok", "app-store"],
    })).rejects.toThrow("invalid structured output");
  });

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
                country: null,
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
                country: null,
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
                country: null,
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
        themes: [webTheme(), appTheme()],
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
        themes: [webTheme(), appTheme()],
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
                country: null,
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
          appTheme(),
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
                country: null,
                tiktokQueries: duplicate,
              },
            ],
          },
          appTheme(),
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
                country: null,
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
