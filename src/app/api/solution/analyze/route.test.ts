import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { MAX_MODEL_OUTPUT_TOKENS } from "@/lib/llm/models";
import { POST } from "./route";

const NULLABLE_DECISIONS = {
  customer_type: null,
  paying_customer: null,
  problem_to_solve: null,
  what_software_cannot_solve: null,
  business_model: null,
  success_metric: null,
  trigger_timing: null,
  trigger_description: null,
  product_format: null,
  tracking_approach: null,
  privacy_consideration: null,
  interaction_type: null,
  number_of_steps: null,
  key_inputs: null,
  decision_logic: null,
  core_flow_description: null,
  results_display: null,
  trust_elements: null,
  disagreement_handling: null,
  alternative_exploration: null,
  call_to_action: null,
  cta_description: null,
  key_metrics: null,
  attribution_model: null,
  roi_proof_method: null,
  iteration_plan: null,
};

const VALID_ANALYSIS = {
  conversationPhase: "starting_level_1",
  currentLevel: 1,
  levelStatus: {
    "1": {
      complete: false,
      decisions: { ...NULLABLE_DECISIONS, customer_type: "B2C" },
    },
    "2": { complete: false, decisions: { ...NULLABLE_DECISIONS } },
    "3": { complete: false, decisions: { ...NULLABLE_DECISIONS } },
    "4": { complete: false, decisions: { ...NULLABLE_DECISIONS } },
    "5": { complete: false, decisions: { ...NULLABLE_DECISIONS } },
  },
  newDecisions: {
    ...NULLABLE_DECISIONS,
    paying_customer: "Video creators",
  },
  userAskedForRecommendation: false,
  needsChallenge: false,
  levelJustCompleted: null,
  contradictions: [],
  nextQuestion: {
    level: 1,
    question: "Should the end user or the company pay?",
    reasoning: "The paying customer determines the product strategy.",
  },
  isAllComplete: false,
  productSpec: null,
};

const COMPLETE_PRODUCT_SPEC = {
  strategy: {
    customer: "Video creators",
    problem: "Repurposing takes too long",
    businessModel: "SaaS",
    successMetric: "Hours saved",
  },
  userExperience: {
    trigger: "After upload",
    format: "Web app",
    tracking: "Account-based",
  },
  coreMechanics: {
    flow: "Upload then generate",
    logic: "Adapt to each channel",
    inputs: "Source video",
  },
  resultsAndTrust: {
    display: "Preview grid",
    trustElements: "Editable drafts",
    alternatives: "Regenerate",
    cta: "Export",
  },
  measurement: {
    keyMetrics: "Hours saved",
    attribution: "Usage analytics",
    roiProof: "Before/after comparison",
  },
};

function makeCompleteAnalysis(productSpec: typeof COMPLETE_PRODUCT_SPEC | null) {
  return {
    ...VALID_ANALYSIS,
    conversationPhase: "all_complete",
    currentLevel: 5,
    levelStatus: {
      "1": { ...VALID_ANALYSIS.levelStatus["1"], complete: true },
      "2": { ...VALID_ANALYSIS.levelStatus["2"], complete: true },
      "3": { ...VALID_ANALYSIS.levelStatus["3"], complete: true },
      "4": { ...VALID_ANALYSIS.levelStatus["4"], complete: true },
      "5": { ...VALID_ANALYSIS.levelStatus["5"], complete: true },
    },
    isAllComplete: true,
    productSpec,
  };
}

const REQUEST_BODY = {
  modelId: "gpt-5.6-luna",
  messages: [{ role: "user", content: "I'm ready to start." }],
  currentState: null,
  researchContext: {
    selectedProblem: {
      problem: "Creators lose time repurposing videos",
      intensity: 8,
      evidence: "42 recurring complaints",
      quote: "Editing every format takes forever.",
      solutions: ["Automated repurposing"],
      mentions: 42,
    },
  },
};

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/solution/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function makeGeminiResponse(text: string, finishReason = "STOP") {
  return Response.json({
    candidates: [
      {
        content: { parts: [{ text }] },
        finishReason,
      },
    ],
  });
}

function makeOpenAiResponse(
  text: string,
  status: "completed" | "incomplete" = "completed",
) {
  return Response.json({
    status,
    output_text: text,
    output:
      status === "completed"
        ? [
            {
              type: "message",
              content: [{ type: "output_text", text }],
            },
          ]
        : [],
    incomplete_details:
      status === "incomplete" ? { reason: "max_output_tokens" } : null,
  });
}

function getRequestBody(
  fetchMock: ReturnType<typeof vi.fn>,
  callIndex: number,
): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[callIndex] as [string, RequestInit];
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function expectRecursivelyStrictSchema(
  schema: unknown,
  path = "$",
): void {
  expect(isRecord(schema), `${path} must be a schema object`).toBe(true);
  if (!isRecord(schema)) return;

  const declaredTypes = Array.isArray(schema.type)
    ? schema.type
    : [schema.type];
  if (declaredTypes.includes("object")) {
    expect(
      isRecord(schema.properties),
      `${path}.properties must be an object`,
    ).toBe(true);
    if (isRecord(schema.properties)) {
      const propertyKeys = Object.keys(schema.properties).sort();
      const required = Array.isArray(schema.required)
        ? [...schema.required].sort()
        : [];
      expect(required, `${path}.required must contain every property`).toEqual(
        propertyKeys,
      );
      expect(
        schema.additionalProperties,
        `${path}.additionalProperties must be false`,
      ).toBe(false);
      for (const [key, child] of Object.entries(schema.properties)) {
        expectRecursivelyStrictSchema(child, `${path}.properties.${key}`);
      }
    }
  }

  if (schema.items !== undefined) {
    expectRecursivelyStrictSchema(schema.items, `${path}.items`);
  }
  for (const keyword of ["allOf", "anyOf", "oneOf"]) {
    const children = schema[keyword];
    if (!Array.isArray(children)) continue;
    children.forEach((child, index) =>
      expectRecursivelyStrictSchema(child, `${path}.${keyword}[${index}]`),
    );
  }
}

describe("POST /api/solution/analyze", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const originalFetch = globalThis.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalOpenAiKey = process.env.OPENAI_API_KEY;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.OPENAI_API_KEY = "test-openai-key";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;
    if (originalOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalOpenAiKey;
  });

  it("uses Luna and normalizes nullable decisions without losing state", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(VALID_ANALYSIS)),
      )
      .mockResolvedValueOnce(
        makeOpenAiResponse("Let's define who should pay for this solution."),
      );

    const res = await POST(makeRequest(REQUEST_BODY));

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.message).toBe(
      "Let's define who should pay for this solution.",
    );
    expect(data.state.currentLevel).toBe(1);
    expect(data.state.levels[0].decisions).toEqual({
      customer_type: "B2C",
      paying_customer: "Video creators",
    });
    expect(data.analysis.newDecisions).toEqual({
      paying_customer: "Video creators",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const analysisBody = getRequestBody(fetchMock, 0);
    expect(analysisBody).toMatchObject({
      model: "gpt-5.6-luna",
      max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      reasoning: { effort: "max" },
      text: {
        format: {
          type: "json_schema",
          name: "solution_analysis",
          strict: true,
        },
      },
    });
    expect(analysisBody.input).toEqual(
      expect.stringContaining("Analyze this conversation"),
    );

    const conversationBody = getRequestBody(fetchMock, 1);
    expect(conversationBody).toMatchObject({
      model: "gpt-5.6-luna",
      max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      reasoning: { effort: "max" },
    });
    expect(conversationBody).not.toHaveProperty("text");
  });

  it("merges prior, level, and mapped new decisions without null deletion", async () => {
    const analysis = {
      ...VALID_ANALYSIS,
      levelStatus: {
        ...VALID_ANALYSIS.levelStatus,
        "1": {
          complete: true,
          decisions: {
            ...NULLABLE_DECISIONS,
            customer_type: "B2C",
          },
        },
        "2": {
          complete: false,
          decisions: {
            ...NULLABLE_DECISIONS,
            trigger_timing: "Immediate",
          },
        },
      },
      newDecisions: {
        ...NULLABLE_DECISIONS,
        paying_customer: "Video creators",
        product_format: "Widget",
      },
    };
    const currentState = {
      currentLevel: 2,
      levels: [
        {
          level: 1,
          decisions: {
            paying_customer: "Previous payer",
            problem_to_solve: "Repurposing takes too long",
          },
          isComplete: false,
          summary: "previous",
        },
        {
          level: 2,
          decisions: { tracking_approach: "In-session only" },
          isComplete: false,
          summary: "previous",
        },
      ],
      isComplete: false,
    };
    fetchMock
      .mockResolvedValueOnce(makeOpenAiResponse(JSON.stringify(analysis)))
      .mockResolvedValueOnce(makeOpenAiResponse("Merged response."));

    const res = await POST(
      makeRequest({ ...REQUEST_BODY, currentState }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.state.levels[0]).toMatchObject({
      level: 1,
      isComplete: true,
      decisions: {
        customer_type: "B2C",
        paying_customer: "Video creators",
        problem_to_solve: "Repurposing takes too long",
      },
    });
    expect(data.state.levels[0].summary).toContain(
      "problem_to_solve: Repurposing takes too long",
    );
    expect(data.state.levels[1]).toMatchObject({
      level: 2,
      isComplete: false,
      decisions: {
        tracking_approach: "In-session only",
        trigger_timing: "Immediate",
        product_format: "Widget",
      },
    });
  });

  it("retries false completion once and succeeds only with a complete spec", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(makeCompleteAnalysis(null))),
      )
      .mockResolvedValueOnce(
        makeOpenAiResponse(
          JSON.stringify(makeCompleteAnalysis(COMPLETE_PRODUCT_SPEC)),
        ),
      )
      .mockResolvedValueOnce(makeOpenAiResponse("Solution complete."));

    const res = await POST(makeRequest(REQUEST_BODY));

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.nextStep).toBe("solution_complete");
    expect(data.state.isComplete).toBe(true);
    expect(data.analysis.productSpec).toEqual(COMPLETE_PRODUCT_SPEC);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("returns 502 after repeated false completion and never emits solution_complete", async () => {
    const incompleteLevels = makeCompleteAnalysis(COMPLETE_PRODUCT_SPEC);
    incompleteLevels.levelStatus["4"].complete = false;
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(incompleteLevels)),
      )
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(incompleteLevels)),
      );

    const res = await POST(makeRequest(REQUEST_BODY));

    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.message).toBeUndefined();
    expect(data.nextStep).toBeUndefined();
    expect(data.state).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends an OpenAI schema whose objects recursively require every property", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(VALID_ANALYSIS)),
      )
      .mockResolvedValueOnce(makeOpenAiResponse("Strict schema response."));

    const res = await POST(makeRequest(REQUEST_BODY));

    expect(res.status).toBe(200);
    const analysisBody = getRequestBody(fetchMock, 0);
    const text = analysisBody.text;
    expect(isRecord(text)).toBe(true);
    const format = isRecord(text) ? text.format : undefined;
    expect(isRecord(format)).toBe(true);
    const schema = isRecord(format) ? format.schema : undefined;
    expectRecursivelyStrictSchema(schema);

    const root = schema as Record<string, unknown>;
    const properties = root.properties as Record<string, unknown>;
    const newDecisions = properties.newDecisions as Record<string, unknown>;
    const decisionProperties = newDecisions.properties as Record<
      string,
      Record<string, unknown>
    >;
    expect(decisionProperties.customer_type.type).toEqual(["string", "null"]);
  });

  it("uses the selected Gemini model for both calls at the universal cap", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeGeminiResponse(JSON.stringify(VALID_ANALYSIS)),
      )
      .mockResolvedValueOnce(makeGeminiResponse("Gemini coaching response."));

    const res = await POST(
      makeRequest({ ...REQUEST_BODY, modelId: "gemini-3.5-flash" }),
    );

    expect(res.status).toBe(200);
    expect((await res.json()).message).toBe("Gemini coaching response.");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [analysisUrl] = fetchMock.mock.calls[0] as [string, RequestInit];
    const [conversationUrl] = fetchMock.mock.calls[1] as [
      string,
      RequestInit,
    ];
    expect(analysisUrl).toContain(
      "/models/gemini-3.5-flash:generateContent",
    );
    expect(conversationUrl).toContain(
      "/models/gemini-3.5-flash:generateContent",
    );
    expect(getRequestBody(fetchMock, 0).generationConfig).toMatchObject({
      temperature: 0.3,
      maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
      responseMimeType: "application/json",
    });
    expect(getRequestBody(fetchMock, 1).generationConfig).toMatchObject({
      temperature: 0.7,
      maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
      responseMimeType: "text/plain",
    });
  });

  it("defaults a legacy request without modelId to Luna Max", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(VALID_ANALYSIS)),
      )
      .mockResolvedValueOnce(makeOpenAiResponse("Legacy response."));
    const legacyBody = { ...REQUEST_BODY, modelId: undefined };

    const res = await POST(makeRequest(legacyBody));

    expect(res.status).toBe(200);
    expect(getRequestBody(fetchMock, 0).model).toBe("gpt-5.6-luna");
    expect(getRequestBody(fetchMock, 1).model).toBe("gpt-5.6-luna");
  });

  it("rejects an invalid explicit model before either provider call", async () => {
    const res = await POST(
      makeRequest({ ...REQUEST_BODY, modelId: "unsupported-model" }),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 502 without a Level 1 fallback when analysis is incomplete twice", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse('{"currentLevel":', "incomplete"),
      )
      .mockResolvedValueOnce(
        makeOpenAiResponse('{"currentLevel":1', "incomplete"),
      );

    const res = await POST(makeRequest(REQUEST_BODY));

    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.message).toBeUndefined();
    expect(data.state).toBeUndefined();
    expect(data.analysis).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 502 without a message when conversation text is incomplete twice", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(VALID_ANALYSIS)),
      )
      .mockResolvedValueOnce(makeOpenAiResponse("Partial one", "incomplete"))
      .mockResolvedValueOnce(makeOpenAiResponse("Partial two", "incomplete"));

    const res = await POST(makeRequest(REQUEST_BODY));

    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.message).toBeUndefined();
    expect(data.state).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries invalid analysis shapes and returns 502 without a fallback", async () => {
    const invalidAnalysis = {
      ...VALID_ANALYSIS,
      currentLevel: 0,
      nextQuestion: { ...VALID_ANALYSIS.nextQuestion, level: 0 },
    };
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(invalidAnalysis)),
      )
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(invalidAnalysis)),
      );

    const res = await POST(makeRequest(REQUEST_BODY));

    expect(res.status).toBe(502);
    expect((await res.json()).message).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maps missing selected-provider configuration to 503", async () => {
    delete process.env.OPENAI_API_KEY;

    const res = await POST(makeRequest(REQUEST_BODY));

    expect(res.status).toBe(503);
    expect((await res.json()).message).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards screenshot bytes on both analysis and conversation calls", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse(JSON.stringify(VALID_ANALYSIS)),
      )
      .mockResolvedValueOnce(makeOpenAiResponse("The checkout CTA is weak."));
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    const res = await POST(
      makeRequest({
        ...REQUEST_BODY,
        messages: [
          {
            role: "user",
            content: "What do you think of this screen?",
            images: [{ mimeType: "image/png", data: png }],
          },
        ],
      }),
    );

    expect(res.status).toBe(200);
    const analysisBody = getRequestBody(fetchMock, 0);
    expect(analysisBody.input).toEqual([
      {
        role: "user",
        content: [
          { type: "input_text", text: expect.stringContaining("Analyze this conversation") },
          { type: "input_image", image_url: `data:image/png;base64,${png}` },
        ],
      },
    ]);
    const conversationInput = getRequestBody(fetchMock, 1).input as unknown[];
    expect(conversationInput[0]).toMatchObject({ role: "system" });
    expect(conversationInput[1]).toEqual({
      role: "user",
      content: [
        { type: "input_text", text: "What do you think of this screen?" },
        { type: "input_image", image_url: `data:image/png;base64,${png}` },
      ],
    });
  });

  it("skips the 5-level JSON analysis after the solution is already complete", async () => {
    const completeState = {
      currentLevel: 5,
      levels: [
        {
          level: 5,
          decisions: { key_metrics: "Hours saved" },
          isComplete: true,
          summary: "Level 5 done",
        },
      ],
      isComplete: true,
    };
    fetchMock.mockResolvedValueOnce(
      makeOpenAiResponse(
        "Here is a functional description of the waitlist journey.",
      ),
    );

    const res = await POST(
      makeRequest({
        ...REQUEST_BODY,
        currentState: completeState,
        productSpec: COMPLETE_PRODUCT_SPEC,
        briefMarkdown: "# Brief\nWaitlist first.",
        messages: [
          {
            role: "user",
            content: "Give me functional screen descriptions. No UI.",
          },
        ],
      }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.message).toBe(
      "Here is a functional description of the waitlist journey.",
    );
    expect(data.state).toEqual(completeState);
    expect(data.nextStep).toBe("solution_complete");
    expect(data.analysis.isAllComplete).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const followUpBody = getRequestBody(fetchMock, 0);
    expect(followUpBody).not.toHaveProperty("text");
    expect(followUpBody).toMatchObject({
      model: "gpt-5.6-luna",
      reasoning: { effort: "max" },
    });
    const input = followUpBody.input as unknown[];
    expect(input[0]).toMatchObject({ role: "system" });
    expect(JSON.stringify(input[0])).toContain("already complete");
    expect(JSON.stringify(input[0])).toContain("Waitlist first.");
    expect(JSON.stringify(input[0])).toContain("Hours saved");
    expect(input[1]).toEqual({
      role: "user",
      content: "Give me functional screen descriptions. No UI.",
    });
  });

  it("uses the follow-up path when a brief exists even if analysis is not marked complete", async () => {
    fetchMock.mockResolvedValueOnce(
      makeOpenAiResponse("Journey map for the waitlist."),
    );

    const res = await POST(
      makeRequest({
        ...REQUEST_BODY,
        currentState: {
          currentLevel: 5,
          levels: [],
          isComplete: false,
        },
        briefMarkdown: "# Brief\nWaitlist first.",
        messages: [
          {
            role: "user",
            content: "Give me functional screen descriptions.",
          },
        ],
      }),
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getRequestBody(fetchMock, 0)).not.toHaveProperty("text");
    expect((await res.json()).nextStep).toBe("solution_complete");
  });

  it("drops empty image-stripped history instead of failing follow-up", async () => {
    fetchMock.mockResolvedValueOnce(makeOpenAiResponse("Journey map."));
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    const res = await POST(
      makeRequest({
        ...REQUEST_BODY,
        currentState: {
          currentLevel: 5,
          levels: [],
          isComplete: true,
        },
        briefMarkdown: "# Brief\nWaitlist first.",
        messages: [
          {
            role: "user",
            content: "",
            images: [{ mimeType: "image/png", data: png }],
          },
          { role: "user", content: "Describe every screen." },
        ],
      }),
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const input = getRequestBody(fetchMock, 0).input as unknown[];
    expect(input).toHaveLength(2);
    expect(input[1]).toEqual({
      role: "user",
      content: "Describe every screen.",
    });
  });

  it("returns a partial follow-up instead of 502 when Luna stops early", async () => {
    fetchMock.mockResolvedValueOnce(
      makeOpenAiResponse("Journey 1 is the waitlist.", "incomplete"),
    );

    const res = await POST(
      makeRequest({
        ...REQUEST_BODY,
        currentState: {
          currentLevel: 5,
          levels: [],
          isComplete: true,
        },
        briefMarkdown: "# Brief\nWaitlist first.",
        messages: [
          { role: "user", content: "Describe every screen." },
        ],
      }),
    );

    expect(res.status).toBe(200);
    expect((await res.json()).message).toBe("Journey 1 is the waitlist.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("saves a requested document to Notes instead of leaving the spec in chat", async () => {
    fetchMock.mockResolvedValueOnce(
      makeOpenAiResponse(`# Screens & prompts

## Onboarding
Ask when the friendship ended.`),
    );

    const res = await POST(
      makeRequest({
        ...REQUEST_BODY,
        currentState: {
          currentLevel: 5,
          levels: [],
          isComplete: true,
        },
        briefMarkdown: "# Brief\nWaitlist first.",
        messages: [
          {
            role: "user",
            content:
              "ok créé moi document dans la section solution avec l'ensemble des ecrans/prompts",
          },
        ],
      }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.message).toContain("C’est dans Notes");
    expect(data.message).not.toContain("Ask when the friendship ended");
    expect(data.documentUpdates).toHaveLength(1);
    expect(data.documentUpdates[0].title).toBe("Screens & prompts");
    expect(data.documentUpdates[0].content[0].value).toContain(
      "Ask when the friendship ended",
    );
  });
});
