import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "./route";
import type { BacklogStory, ProductSpec } from "@/types";
import { MAX_MODEL_OUTPUT_TOKENS } from "@/lib/llm/models";
import {
  expectRecursivelyStrictSchema,
  getOpenAiSchema,
  getRequestBody,
  makeOpenAiResponse,
} from "../../model-route-test-helpers";

const mockSpec: ProductSpec = {
  strategy: { customer: "B2C", problem: "P", businessModel: "A", successMetric: "M" },
  userExperience: { trigger: "T", format: "W", tracking: "I" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "A", roiProof: "R" },
};

const mockStory: BacklogStory = {
  id: "story_1",
  featureId: "feature_1",
  title: "As a user I want X so that Y",
  acceptanceCriteria: [{ id: "ac_1", given: "G", when: "W", then: "T" }],
  priority: "P0",
  estimate: "M",
};

function makeAcceptanceCriteria(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    given: `G${index}`,
    when: `W${index}`,
    then: `T${index}`,
  }));
}

function geminiResp(obj: unknown) {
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

function req(body: unknown) {
  return new Request("http://localhost/api/solution/scoping/refine", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/solution/scoping/refine", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.OPENAI_API_KEY = "test-openai-key";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("regenerate-ac returns 1 story with new AC", async () => {
    fetchMock.mockResolvedValueOnce(
      geminiResp({
        title: mockStory.title,
        priority: "P0",
        acceptanceCriteria: [
          { given: "G2", when: "W2", then: "T2" },
          { given: "G3", when: "W3", then: "T3" },
        ],
      }),
    );
    const res = await POST(
      req({
        action: "regenerate-ac",
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stories).toHaveLength(1);
    expect(data.stories[0].acceptanceCriteria).toHaveLength(2);
    expect(data.stories[0].id).toBe("story_1");
  });

  it("split returns 2 stories with new IDs", async () => {
    fetchMock.mockResolvedValueOnce(
      geminiResp({
        stories: [
          { title: "Story A", priority: "P2", acceptanceCriteria: makeAcceptanceCriteria(2) },
          { title: "Story B", priority: "P2", acceptanceCriteria: makeAcceptanceCriteria(2) },
        ],
      }),
    );
    const res = await POST(
      req({
        action: "split",
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stories).toHaveLength(2);
    expect(data.stories[0].id).not.toBe("story_1");
    expect(data.stories.every((story: BacklogStory) => story.priority === "P0")).toBe(true);
    expect(data.stories.every((story: BacklogStory) => story.featureId === "feature_1")).toBe(true);
    expect(data.stories.every((story: BacklogStory) => story.estimate === "M")).toBe(true);
  });

  it("refine-title returns story with new title", async () => {
    fetchMock.mockResolvedValueOnce(geminiResp({ title: "Clearer title" }));
    const res = await POST(
      req({
        action: "refine-title",
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stories[0].title).toBe("Clearer title");
  });

  it("returns 400 on unknown action", async () => {
    const res = await POST(
      req({ action: "something-else", projectId: "p1", story: mockStory, context: { productSpec: mockSpec } }),
    );
    expect(res.status).toBe(400);
  });

  it.each([
    ["missing context", undefined],
    ["invalid context", "not-an-object"],
    ["missing productSpec", {}],
    ["null productSpec", { productSpec: null }],
    [
      "invalid nested productSpec",
      {
        productSpec: {
          ...mockSpec,
          strategy: { ...mockSpec.strategy, customer: 42 },
        },
      },
    ],
  ])("returns 400 for %s before provider execution", async (_label, context) => {
    const res = await POST(
      req({
        action: "regenerate-ac",
        projectId: "p1",
        story: mockStory,
        context,
      }),
    );

    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([1, 5])(
    "retries once then returns 502 when regenerate-ac returns %s criteria",
    async (count) => {
      const invalid = {
        title: mockStory.title,
        priority: mockStory.priority,
        acceptanceCriteria: makeAcceptanceCriteria(count),
      };
      fetchMock.mockImplementation(() =>
        Promise.resolve(makeOpenAiResponse(invalid)),
      );

      const res = await POST(
        req({
          action: "regenerate-ac",
          modelId: "gpt-5.6-luna",
          projectId: "p1",
          story: mockStory,
          context: { productSpec: mockSpec },
        }),
      );

      expect(res.status).toBe(502);
      expect((await res.json()).stories).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it.each([1, 5])(
    "retries once then returns 502 when a split child returns %s criteria",
    async (count) => {
      const invalid = {
        stories: [
          {
            title: "Story A",
            priority: "P2",
            acceptanceCriteria: makeAcceptanceCriteria(count),
          },
          {
            title: "Story B",
            priority: "P2",
            acceptanceCriteria: makeAcceptanceCriteria(2),
          },
        ],
      };
      fetchMock.mockImplementation(() =>
        Promise.resolve(makeOpenAiResponse(invalid)),
      );

      const res = await POST(
        req({
          action: "split",
          modelId: "gpt-5.6-luna",
          projectId: "p1",
          story: mockStory,
          context: { productSpec: mockSpec },
        }),
      );

      expect(res.status).toBe(502);
      expect((await res.json()).stories).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it("retries once on invalid JSON then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: "garbage" }] },
                finishReason: "STOP",
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(geminiResp({ title: "Better" }));

    const res = await POST(
      req({
        action: "refine-title",
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 502 when both attempts fail to produce valid JSON", async () => {
    fetchMock.mockImplementation(
      () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: "still garbage" }] },
                finishReason: "STOP",
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const res = await POST(
      req({
        action: "regenerate-ac",
        modelId: "gemini-3.6-flash",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );
    expect(res.status).toBe(502);
  });

  it("uses action-specific recursively strict OpenAI schemas at 20,000 tokens", async () => {
    const cases = [
      {
        action: "regenerate-ac",
        value: {
          title: mockStory.title,
          priority: "P0",
          acceptanceCriteria: makeAcceptanceCriteria(2),
        },
        schemaName: "refined_acceptance_criteria",
      },
      {
        action: "split",
        value: {
          stories: [
            {
              title: "Story A",
              priority: "P0",
              acceptanceCriteria: makeAcceptanceCriteria(2),
            },
            {
              title: "Story B",
              priority: "P0",
              acceptanceCriteria: makeAcceptanceCriteria(2),
            },
          ],
        },
        schemaName: "split_backlog_story",
      },
      {
        action: "refine-title",
        value: { title: "Clearer title" },
        schemaName: "refined_story_title",
      },
    ] as const;

    for (const testCase of cases) {
      fetchMock.mockResolvedValueOnce(makeOpenAiResponse(testCase.value));
      const res = await POST(
        req({
          action: testCase.action,
          modelId: "gpt-5.6-luna",
          projectId: "p1",
          story: mockStory,
          context: { productSpec: mockSpec },
        }),
      );

      expect(res.status).toBe(200);
      const callIndex = fetchMock.mock.calls.length - 1;
      expect(getRequestBody(fetchMock, callIndex)).toMatchObject({
        model: "gpt-5.6-luna",
        max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
        text: {
          format: {
            type: "json_schema",
            name: testCase.schemaName,
            strict: true,
          },
        },
      });
      const schema = getOpenAiSchema(fetchMock, callIndex);
      expect(schema).toMatchObject({ type: "object" });
      if (testCase.action === "regenerate-ac") {
        expect(schema).toMatchObject({
          properties: {
            acceptanceCriteria: { minItems: 2, maxItems: 4 },
          },
        });
      }
      if (testCase.action === "split") {
        expect(schema).toMatchObject({
          properties: {
            stories: {
              minItems: 2,
              maxItems: 2,
              items: {
                properties: {
                  acceptanceCriteria: { minItems: 2, maxItems: 4 },
                },
              },
            },
          },
        });
      }
      expectRecursivelyStrictSchema(schema);
    }
  });

  it("uses the explicitly selected Gemini model at the universal ceiling", async () => {
    fetchMock.mockResolvedValueOnce(geminiResp({ title: "Clearer title" }));

    const res = await POST(
      req({
        action: "refine-title",
        modelId: "gemini-3.5-flash",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );

    expect(res.status).toBe(200);
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/models/gemini-3.5-flash:generateContent");
    expect(getRequestBody(fetchMock).generationConfig).toMatchObject({
      temperature: 0.6,
      maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
      responseMimeType: "application/json",
    });
  });

  it("defaults a legacy request without modelId to Luna", async () => {
    fetchMock.mockResolvedValueOnce(
      makeOpenAiResponse({ title: "Legacy refined title" }),
    );

    const res = await POST(
      req({
        action: "refine-title",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );

    expect(res.status).toBe(200);
    expect(getRequestBody(fetchMock).model).toBe("gpt-5.6-luna");
  });

  it("rejects an invalid explicit model before provider execution", async () => {
    const res = await POST(
      req({
        action: "refine-title",
        modelId: "unknown-model",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).stories).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries parser-invalid JSON on Luna with the same 20,000-token ceiling", async () => {
    fetchMock
      .mockResolvedValueOnce(makeOpenAiResponse({ title: "" }))
      .mockResolvedValueOnce(makeOpenAiResponse({ title: "Better title" }));

    const res = await POST(
      req({
        action: "refine-title",
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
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

  it("returns 502 with no stories after repeated parser-invalid output", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(makeOpenAiResponse({ title: "" })),
    );

    const res = await POST(
      req({
        action: "refine-title",
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );

    expect(res.status).toBe(502);
    expect((await res.json()).stories).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("maps missing Luna configuration to 503 without an artifact", async () => {
    delete process.env.OPENAI_API_KEY;

    const res = await POST(
      req({
        action: "refine-title",
        modelId: "gpt-5.6-luna",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );

    expect(res.status).toBe(503);
    expect((await res.json()).stories).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
