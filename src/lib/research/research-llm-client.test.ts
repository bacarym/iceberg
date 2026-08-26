import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ResearchModelError,
  callResearchModel,
} from "./research-llm-client";
import { MAX_MODEL_OUTPUT_TOKENS } from "@/lib/llm/models";

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string" },
  },
  required: ["answer"],
  additionalProperties: false,
};

function isAnswer(value: unknown): value is { answer: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "answer" in value &&
    typeof value.answer === "string"
  );
}

function geminiResponse(text: string): Response {
  return Response.json({
    candidates: [
      {
        content: { parts: [{ text }] },
        finishReason: "STOP",
      },
    ],
  });
}

function openAiResponse(text: string): Response {
  return Response.json({
    status: "completed",
    output_text: text,
    output: [
      {
        type: "message",
        content: [{ type: "output_text", text }],
      },
    ],
  });
}

describe("callResearchModel", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalOpenAiKey = process.env.OPENAI_API_KEY;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.OPENAI_API_KEY = "test-openai-key";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalGeminiKey;
    if (originalOpenAiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalOpenAiKey;
  });

  it("uses the selected Gemini model with the universal output cap despite a legacy override", async () => {
    fetchMock.mockResolvedValueOnce(geminiResponse('{"answer":"ok"}'));

    const result = await callResearchModel<{ answer: string }>({
      modelId: "gemini-3.5-flash",
      prompt: "Return an answer",
      schemaName: "answer",
      schema: RESPONSE_SCHEMA,
      maxOutputTokens: 1200,
      decode: isAnswer,
    });

    expect(result).toEqual({ answer: "ok" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(url).toContain("/models/gemini-3.5-flash:generateContent");
    expect(body.generationConfig).toMatchObject({
      maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
      responseMimeType: "application/json",
    });
    expect(body.generationConfig).not.toHaveProperty("thinkingConfig");
  });

  it("uses OpenAI Responses with maximum reasoning and the universal output cap", async () => {
    fetchMock.mockResolvedValueOnce(openAiResponse('{"answer":"deep"}'));

    const result = await callResearchModel<{ answer: string }>({
      modelId: "gpt-5.6-luna",
      prompt: "Research this",
      schemaName: "answer",
      schema: RESPONSE_SCHEMA,
      maxOutputTokens: 2400,
      decode: isAnswer,
    });

    expect(result).toEqual({ answer: "deep" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-openai-key",
    );
    expect(body).toMatchObject({
      model: "gpt-5.6-luna",
      input: "Research this",
      store: false,
      reasoning: { effort: "max" },
      max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      text: {
        format: {
          type: "json_schema",
          name: "answer",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
    });
  });

  it("retries the same model once after invalid JSON", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse("not-json"))
      .mockResolvedValueOnce(geminiResponse('{"answer":"retry"}'));

    const result = await callResearchModel<{ answer: string }>({
      modelId: "gemini-3.6-flash",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: RESPONSE_SCHEMA,
      decode: isAnswer,
    });

    expect(result.answer).toBe("retry");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain("gemini-3.6-flash");
    expect(fetchMock.mock.calls[1][0]).toContain("gemini-3.6-flash");
    for (const call of fetchMock.mock.calls) {
      const body = JSON.parse((call[1] as RequestInit).body as string);
      expect(body.generationConfig.maxOutputTokens).toBe(
        MAX_MODEL_OUTPUT_TOKENS,
      );
    }
  });

  it("retries once when JSON is valid but does not match the requested schema", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse("{}"))
      .mockResolvedValueOnce(geminiResponse('{"answer":"validated"}'));

    const result = await callResearchModel<{ answer: string }>({
      modelId: "gemini-3.6-flash",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: RESPONSE_SCHEMA,
      decode: isAnswer,
    });

    expect(result.answer).toBe("validated");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries the same OpenAI model once after an incomplete response", async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          status: "incomplete",
          incomplete_details: { reason: "max_output_tokens" },
          output: [],
        }),
      )
      .mockResolvedValueOnce(openAiResponse('{"answer":"complete"}'));

    const result = await callResearchModel<{ answer: string }>({
      modelId: "gpt-5.6-luna",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: RESPONSE_SCHEMA,
      decode: isAnswer,
    });

    expect(result.answer).toBe("complete");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(
      (fetchMock.mock.calls[1][1] as RequestInit).body as string,
    );
    expect(secondBody.model).toBe("gpt-5.6-luna");
    expect(secondBody.max_output_tokens).toBe(MAX_MODEL_OUTPUT_TOKENS);
  });

  it("preserves semantic validation and retries invalid output once", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse('{"answer":"short"}'))
      .mockResolvedValueOnce(
        geminiResponse('{"answer":"long enough to be accepted"}'),
      );

    const result = await callResearchModel<{ answer: string }>({
      modelId: "gemini-3.6-flash",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: RESPONSE_SCHEMA,
      decode: isAnswer,
      validate: (value) => value.answer.length > 10,
    });

    expect(result.answer).toBe("long enough to be accepted");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("requires a decoder for typed research calls at compile time", () => {
    if (false) {
      // @ts-expect-error Typed research calls require an explicit decoder.
      void callResearchModel<{ answer: string }>({
        modelId: "gemini-3.6-flash",
        prompt: "Return JSON",
        schemaName: "answer",
        schema: RESPONSE_SCHEMA,
      });
    }
    expect(true).toBe(true);
  });

  it("retries research decode failures once before mapping invalid_output", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse('{"answer":123}'))
      .mockResolvedValueOnce(geminiResponse('{"answer":456}'));

    await expect(
      callResearchModel<{ answer: string }>({
        modelId: "gemini-3.6-flash",
        prompt: "Return JSON",
        schemaName: "answer",
        schema: { type: "object" },
        decode: isAnswer,
      }),
    ).rejects.toMatchObject({
      name: "ResearchModelError",
      code: "invalid_output",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("surfaces refusals without retrying or exposing provider payloads", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [{ type: "refusal", refusal: "Cannot comply" }],
          },
        ],
      }),
    );

    const promise = callResearchModel({
      modelId: "gpt-5.6-luna",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: RESPONSE_SCHEMA,
    });

    await expect(promise).rejects.toBeInstanceOf(ResearchModelError);
    await expect(promise).rejects.toMatchObject({
      name: "ResearchModelError",
      code: "refusal",
      message: "The selected model refused the research request.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns a configuration error before fetch when the provider key is missing", async () => {
    delete process.env.OPENAI_API_KEY;

    await expect(
      callResearchModel({
        modelId: "gpt-5.6-luna",
        prompt: "Return JSON",
        schemaName: "answer",
        schema: RESPONSE_SCHEMA,
      }),
    ).rejects.toMatchObject({
      code: "configuration",
      message: "OPENAI_API_KEY is not configured.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
