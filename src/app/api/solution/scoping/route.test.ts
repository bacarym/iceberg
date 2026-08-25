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
  strategy: { customer: "B2C", problem: "P", businessModel: "Aff", successMetric: "M" },
  userExperience: { trigger: "T", format: "Widget", tracking: "I" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "A", roiProof: "R" },
};

function makeAcceptanceCriteria(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    given: `G${index}`,
    when: `W${index}`,
    then: `T${index}`,
  }));
}

const validArray = Array.from({ length: 5 }, (_, i) => ({
  featureId: i % 2 === 0 ? "f1" : "f2",
  title: `As a user I want X${i} so that Y${i}`,
  description: null,
  acceptanceCriteria: makeAcceptanceCriteria(2),
  priority: i % 2 === 0 ? "P0" : "P1",
  estimate: null,
}));

function geminiResp(payload: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify({ stories: payload }) }],
          },
          finishReason: "STOP",
        },
      ],
    }),
    { status: 200 },
  );
}

function openAiBacklogResponse(payload: unknown) {
  return makeOpenAiResponse({ stories: payload });
}

function req(body: unknown) {
  return new Request("http://localhost/api/solution/scoping", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/solution/scoping", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.OPENAI_API_KEY = "test-openai-key";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("happy path: returns Backlog with stories", async () => {
    fetchMock.mockResolvedValueOnce(geminiResp(validArray));
    const res = await POST(
      req({
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        modelId: "gemini-3.6-flash",
        mvpFeatures: [
          { id: "f1", title: "F1", priority: "P0", description: "d" },
          { id: "f2", title: "F2", priority: "P1", description: "d" },
        ],
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.backlog.stories).toHaveLength(5);
  });

  it("retries once after invalid output then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResp("garbage"))
      .mockResolvedValueOnce(geminiResp(validArray));
    const res = await POST(
      req({
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        mvpFeatures: [],
      }),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 502 when both attempts fail", async () => {
    fetchMock.mockImplementation(() => geminiResp("garbage"));
    const res = await POST(
      req({
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        mvpFeatures: [],
      }),
    );
    expect(res.status).toBe(502);
  });

  it.each([1, 5])(
    "retries once then returns 502 when a story contains %s acceptance criteria",
    async (count) => {
      const invalid = validArray.map((story, index) =>
        index === 0
          ? { ...story, acceptanceCriteria: makeAcceptanceCriteria(count) }
          : story,
      );
      fetchMock.mockImplementation(() =>
        Promise.resolve(openAiBacklogResponse(invalid)),
      );

      const res = await POST(
        req({
          modelId: "gpt-5.6-luna",
          projectId: "p1",
          projectName: "T",
          productSpec: mockSpec,
          mvpFeatures: [],
        }),
      );

      expect(res.status).toBe(502);
      expect((await res.json()).backlog).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it("returns 400 on missing projectId or productSpec", async () => {
    const res = await POST(req({ projectName: "T" }));
    expect(res.status).toBe(400);
  });

  it("uses Luna with a recursively strict OpenAI schema and 20,000-token ceiling", async () => {
    fetchMock.mockResolvedValueOnce(openAiBacklogResponse(validArray));

    const res = await POST(
      req({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        mvpFeatures: [],
      }),
    );

    expect(res.status).toBe(200);
    expect(getRequestBody(fetchMock)).toMatchObject({
      model: "gpt-5.6-luna",
      max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      text: {
        format: {
          type: "json_schema",
          name: "solution_backlog",
          strict: true,
        },
      },
    });
    const schema = getOpenAiSchema(fetchMock);
    expect(schema).toMatchObject({
      type: "object",
      properties: {
        stories: {
          items: {
            properties: {
              featureId: { type: ["string", "null"] },
              description: { type: ["string", "null"] },
              acceptanceCriteria: {
                minItems: 2,
                maxItems: 4,
              },
              estimate: { type: ["string", "null"] },
            },
          },
        },
      },
    });
    expectRecursivelyStrictSchema(schema);
  });

  it("uses the explicitly selected Gemini model at the universal ceiling", async () => {
    fetchMock.mockResolvedValueOnce(geminiResp(validArray));

    const res = await POST(
      req({
        modelId: "gemini-3.5-flash",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        mvpFeatures: [],
      }),
    );

    expect(res.status).toBe(200);
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/models/gemini-3.5-flash:generateContent");
    expect(getRequestBody(fetchMock).generationConfig).toMatchObject({
      temperature: 0.5,
      maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
      responseMimeType: "application/json",
    });
  });

  it("defaults a legacy request without modelId to Luna", async () => {
    fetchMock.mockResolvedValueOnce(openAiBacklogResponse(validArray));

    const res = await POST(
      req({
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        mvpFeatures: [],
      }),
    );

    expect(res.status).toBe(200);
    expect(getRequestBody(fetchMock).model).toBe("gpt-5.6-luna");
  });

  it("rejects an invalid explicit model before provider execution", async () => {
    const res = await POST(
      req({
        modelId: "unknown-model",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).backlog).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries parser-invalid JSON on Luna with the same 20,000-token ceiling", async () => {
    const invalid = validArray.map((story, index) =>
      index === 0 ? { ...story, title: "" } : story,
    );
    fetchMock
      .mockResolvedValueOnce(openAiBacklogResponse(invalid))
      .mockResolvedValueOnce(openAiBacklogResponse(validArray));

    const res = await POST(
      req({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        mvpFeatures: [],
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

  it("returns 502 with no backlog after repeated parser-invalid output", async () => {
    const invalid = validArray.map((story, index) =>
      index === 0 ? { ...story, title: "" } : story,
    );
    fetchMock.mockImplementation(() =>
      Promise.resolve(openAiBacklogResponse(invalid)),
    );

    const res = await POST(
      req({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        mvpFeatures: [],
      }),
    );

    expect(res.status).toBe(502);
    expect((await res.json()).backlog).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maps missing Luna configuration to 503 without an artifact", async () => {
    delete process.env.OPENAI_API_KEY;

    const res = await POST(
      req({
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(503);
    expect((await res.json()).backlog).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
