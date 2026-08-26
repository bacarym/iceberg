import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_MODEL_OUTPUT_TOKENS } from "@/lib/llm/models";
import {
  getRequestBody,
  makeGeminiResponse,
  makeOpenAiResponse,
} from "../model-route-test-helpers";
import { POST } from "./route";

const REQUEST_BODY = {
  modelId: "gpt-5.6-luna",
  researchReport: {
    title: "Creator workflows",
    topProblems: [
      {
        problem: "Repurposing takes too long",
        intensity: 8,
        evidence: "42 recurring complaints",
      },
    ],
    insights: ["Creators repeat the same edits for every channel."],
  },
  selectedProblem: {
    problem: "Repurposing takes too long",
    intensity: 8,
    evidence: "42 recurring complaints",
    quote: "Editing every format takes forever.",
  },
};

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/solution/welcome", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/solution/welcome", () => {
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

  it("uses Luna through OpenAI with the universal output ceiling", async () => {
    fetchMock.mockResolvedValueOnce(
      makeOpenAiResponse("A contextual solution welcome."),
    );

    const response = await POST(makeRequest(REQUEST_BODY));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      message: "A contextual solution welcome.",
    });
    expect(getRequestBody(fetchMock)).toMatchObject({
      model: "gpt-5.6-luna",
      max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      reasoning: { effort: "max" },
    });
  });

  it("uses the explicitly selected Gemini model and preserves temperature", async () => {
    fetchMock.mockResolvedValueOnce(
      makeGeminiResponse("Gemini solution welcome."),
    );

    const response = await POST(
      makeRequest({ ...REQUEST_BODY, modelId: "gemini-3.5-flash" }),
    );

    expect(response.status).toBe(200);
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/models/gemini-3.5-flash:generateContent");
    expect(getRequestBody(fetchMock).generationConfig).toMatchObject({
      temperature: 0.7,
      maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
      responseMimeType: "text/plain",
    });
  });

  it("defaults a legacy request without modelId to Luna", async () => {
    fetchMock.mockResolvedValueOnce(makeOpenAiResponse("Legacy welcome."));
    const legacyBody = {
      researchReport: REQUEST_BODY.researchReport,
      selectedProblem: REQUEST_BODY.selectedProblem,
    };

    const response = await POST(makeRequest(legacyBody));

    expect(response.status).toBe(200);
    expect(getRequestBody(fetchMock).model).toBe("gpt-5.6-luna");
  });

  it("rejects an invalid explicit model before calling a provider", async () => {
    const response = await POST(
      makeRequest({ ...REQUEST_BODY, modelId: "unknown-model" }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).message).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 502 without a partial message after repeated incomplete output", async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeOpenAiResponse("Partial welcome one", "incomplete"),
      )
      .mockResolvedValueOnce(
        makeOpenAiResponse("Partial welcome two", "incomplete"),
      );

    const response = await POST(makeRequest(REQUEST_BODY));

    expect(response.status).toBe(502);
    expect((await response.json()).message).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (let index = 0; index < 2; index += 1) {
      expect(getRequestBody(fetchMock, index)).toMatchObject({
        model: "gpt-5.6-luna",
        max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      });
    }
  });

  it("maps missing selected-provider configuration to 503", async () => {
    delete process.env.OPENAI_API_KEY;

    const response = await POST(makeRequest(REQUEST_BODY));

    expect(response.status).toBe(503);
    expect((await response.json()).message).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
