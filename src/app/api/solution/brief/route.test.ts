import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "./route";
import type { ProductSpec } from "@/types";
import { MAX_MODEL_OUTPUT_TOKENS } from "@/lib/llm/models";
import {
  expectRecursivelyStrictSchema,
  getOpenAiSchema,
  getRequestBody,
  makeOpenAiResponse,
} from "../model-route-test-helpers";

const mockSpec: ProductSpec = {
  strategy: { customer: "B2C", problem: "P", businessModel: "Affiliate", successMetric: "M" },
  userExperience: { trigger: "T", format: "Widget", tracking: "In-session" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "UTM", roiProof: "R" },
};

function makeGeminiResponse(obj: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: { parts: [{ text: JSON.stringify(obj) }] },
          finishReason: "STOP",
        },
      ],
    }),
    { status: 200 },
  );
}

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/solution/brief", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/solution/brief", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.OPENAI_API_KEY = "test-openai-key";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  const makeFeatures = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      id: `f${index}`,
      title: `Feature ${index}`,
      priority: index < 3 ? ("P0" as const) : ("P1" as const),
      description: `Description ${index}`,
    }));

  const validPayload = {
    executiveSummary: "A summary.",
    personas: [
      {
        name: "N",
        description: "D",
        quote: null,
        painPoints: [],
        goals: [],
      },
    ],
    problemEvidence: {
      problem: "P",
      intensity: 7,
      mentions: 20,
      quote: null,
      sources: 5,
    },
    solutionOverview: "Overview.",
    mvpFeatures: makeFeatures(4),
    userFlows: [{ name: "F", steps: ["s"] }],
    techStack: {
      frontend: "Next",
      backend: "Next",
      database: "Pg",
      hosting: "V",
      thirdPartyApis: [],
      reasoning: "R",
    },
  };

  it("returns a Brief on happy path", async () => {
    fetchMock.mockResolvedValueOnce(makeGeminiResponse(validPayload));

    const res = await POST(
      makeRequest({
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.brief).toBeDefined();
    expect(data.brief.projectId).toBe("p1");
    expect(data.brief.markdown).toContain("# Test — Build Brief");
    expect(data.brief.markdown).toContain("## Executive Summary");
  });

  it("retries once on invalid JSON then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: "not json at all" }] },
                finishReason: "STOP",
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(makeGeminiResponse(validPayload));

    const res = await POST(
      makeRequest({
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 502 after retry also fails", async () => {
    fetchMock.mockImplementation(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: "still not json" }] },
                finishReason: "STOP",
              },
            ],
          }),
          { status: 200 },
        ),
    );

    const res = await POST(
      makeRequest({
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.error).toBeTruthy();
  });

  it.each([3, 9])(
    "retries once then returns 502 when the brief contains %s MVP features",
    async (count) => {
      const invalid = { ...validPayload, mvpFeatures: makeFeatures(count) };
      fetchMock.mockImplementation(() =>
        Promise.resolve(makeOpenAiResponse(invalid)),
      );

      const res = await POST(
        makeRequest({
          modelId: "gpt-5.6-luna",
          projectId: "p1",
          projectName: "Test",
          productSpec: mockSpec,
        }),
      );

      expect(res.status).toBe(502);
      expect((await res.json()).brief).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it("returns 400 when projectId or productSpec missing", async () => {
    const res = await POST(makeRequest({ projectName: "Test" }));
    expect(res.status).toBe(400);
  });

  it("returns 503 when the selected Gemini key is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await POST(
      makeRequest({
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
      }),
    );
    expect(res.status).toBe(503);
  });

  it("uses Luna with a recursively strict OpenAI schema and 20,000-token ceiling", async () => {
    fetchMock.mockResolvedValueOnce(makeOpenAiResponse(validPayload));

    const res = await POST(
      makeRequest({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(200);
    const body = getRequestBody(fetchMock);
    expect(body).toMatchObject({
      model: "gpt-5.6-luna",
      max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      text: {
        format: {
          type: "json_schema",
          name: "build_brief",
          strict: true,
        },
      },
    });
    const schema = getOpenAiSchema(fetchMock);
    expect(schema).toMatchObject({
      properties: {
        personas: {
          items: {
            properties: {
              quote: { type: ["string", "null"] },
            },
          },
        },
        problemEvidence: {
          properties: {
            quote: { type: ["string", "null"] },
          },
        },
        mvpFeatures: {
          minItems: 4,
          maxItems: 8,
        },
      },
    });
    expectRecursivelyStrictSchema(schema);
  });

  it("uses the explicitly selected Gemini model at the universal ceiling", async () => {
    fetchMock.mockResolvedValueOnce(makeGeminiResponse(validPayload));

    const res = await POST(
      makeRequest({
        modelId: "gemini-3.5-flash",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(200);
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/models/gemini-3.5-flash:generateContent");
    expect(getRequestBody(fetchMock).generationConfig).toMatchObject({
      temperature: 0.4,
      maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
      responseMimeType: "application/json",
    });
  });

  it("defaults a legacy request without modelId to Luna", async () => {
    fetchMock.mockResolvedValueOnce(makeOpenAiResponse(validPayload));

    const res = await POST(
      makeRequest({
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(200);
    expect(getRequestBody(fetchMock).model).toBe("gpt-5.6-luna");
  });

  it("rejects an invalid explicit model before provider execution", async () => {
    const res = await POST(
      makeRequest({
        modelId: "unknown-model",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).brief).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries parser-invalid JSON on Luna with the same 20,000-token ceiling", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse({ ...validPayload, executiveSummary: "" }),
      )
      .mockResolvedValueOnce(makeOpenAiResponse(validPayload));

    const res = await POST(
      makeRequest({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (let index = 0; index < 2; index += 1) {
      expect(getRequestBody(fetchMock, index)).toMatchObject({
        model: "gpt-5.6-luna",
        max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      });
    }
  });

  it("returns 502 with no brief after repeated parser-invalid output", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        makeOpenAiResponse({ ...validPayload, executiveSummary: "" }),
      ),
    );

    const res = await POST(
      makeRequest({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(502);
    expect((await res.json()).brief).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maps missing Luna configuration to 503 without an artifact", async () => {
    delete process.env.OPENAI_API_KEY;

    const res = await POST(
      makeRequest({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(503);
    expect((await res.json()).brief).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards screenshot bytes to the brief model call", async () => {
    fetchMock.mockResolvedValueOnce(makeOpenAiResponse(validPayload));
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    const res = await POST(
      makeRequest({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
        images: [{ mimeType: "image/png", data: png }],
      }),
    );

    expect(res.status).toBe(200);
    expect(getRequestBody(fetchMock).input).toEqual([
      {
        role: "user",
        content: [
          { type: "input_text", text: expect.stringContaining("build brief") },
          { type: "input_image", image_url: `data:image/png;base64,${png}` },
        ],
      },
    ]);
  });
});
