import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ModelClientError,
  callModelJson,
  callModelText,
  isModelConfigured,
  type CallModelJsonTypedOptions,
} from "./client";
import {
  MAX_MODEL_OUTPUT_TOKENS,
  type AppModelId,
} from "./models";

const ANSWER_SCHEMA = {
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

type JsonConversationKeys = Extract<
  "system" | "messages",
  keyof CallModelJsonTypedOptions<{ answer: string }>
>;
const JSON_OPTIONS_ARE_PROMPT_ONLY: JsonConversationKeys extends never
  ? true
  : false = true;

function geminiResponse(
  text: string,
  finishReason = "STOP",
): Response {
  return Response.json({
    candidates: [
      {
        content: { parts: [{ text }] },
        finishReason,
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

function requestBody(call: unknown): Record<string, unknown> {
  const [, init] = call as [string, RequestInit];
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

describe("provider-neutral model client", () => {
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

  it("checks selected-model configuration without exposing provider env logic", () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    expect(isModelConfigured("gpt-5.6-luna")).toBe(false);
    expect(isModelConfigured("gemini-3.6-flash")).toBe(false);

    process.env.OPENAI_API_KEY = "  ";
    process.env.GEMINI_API_KEY = "test-gemini-key";
    expect(isModelConfigured("gpt-5.6-luna")).toBe(false);
    expect(isModelConfigured("gemini-3.6-flash")).toBe(true);

    process.env.OPENAI_API_KEY = "test-openai-key";
    expect(isModelConfigured("gpt-5.6-luna")).toBe(true);
  });

  it("sends Gemini system and multi-turn text with exactly 20,000 output tokens", async () => {
    fetchMock.mockResolvedValueOnce(geminiResponse("Final answer"));

    const result = await callModelText({
      modelId: "gemini-3.5-flash",
      system: "You are concise.",
      messages: [
        { role: "user", content: "Hello" },
        { role: "assistant", content: "Hi" },
        { role: "user", content: "Continue" },
      ],
      temperature: 0.2,
    });

    expect(result).toBe("Final answer");
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = requestBody(fetchMock.mock.calls[0]);
    expect(url).toContain("/models/gemini-3.5-flash:generateContent");
    expect(body).toMatchObject({
      systemInstruction: {
        parts: [{ text: "You are concise." }],
      },
      contents: [
        { role: "user", parts: [{ text: "Hello" }] },
        { role: "model", parts: [{ text: "Hi" }] },
        { role: "user", parts: [{ text: "Continue" }] },
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
        responseMimeType: "text/plain",
      },
    });
    expect(body.generationConfig).not.toHaveProperty("thinkingConfig");
  });

  it("authenticates Gemini through a header without exposing the key in the URL", async () => {
    fetchMock.mockResolvedValueOnce(geminiResponse("ok"));

    await callModelText({
      modelId: "gemini-3.6-flash",
      prompt: "Hello",
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).search).toBe("");
    expect(url).not.toContain("test-gemini-key");
    expect(new Headers(init.headers).get("x-goog-api-key")).toBe(
      "test-gemini-key",
    );
  });

  it("keeps JSON options limited to a single prompt contract", () => {
    expect(JSON_OPTIONS_ARE_PROMPT_ONLY).toBe(true);
  });

  it("requires an explicit decoder for typed JSON calls at compile time", () => {
    if (false) {
      // @ts-expect-error Typed JSON calls require an explicit decoder.
      void callModelJson<{ answer: string }>({
        modelId: "gemini-3.6-flash",
        prompt: "Return JSON",
        schemaName: "answer",
        schema: ANSWER_SCHEMA,
      });
    }
    expect(true).toBe(true);
  });

  it("sends Gemini JSON prompts with exactly 20,000 output tokens and validates fenced JSON", async () => {
    fetchMock.mockResolvedValueOnce(
      geminiResponse('```json\n{"answer":"ok"}\n```'),
    );

    const result: unknown = await callModelJson({
      modelId: "gemini-3.6-flash",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: ANSWER_SCHEMA,
    });

    expect(result).toEqual({ answer: "ok" });
    const body = requestBody(fetchMock.mock.calls[0]);
    expect(body).toMatchObject({
      contents: [
        {
          role: "user",
          parts: [{ text: "Return JSON" }],
        },
      ],
      generationConfig: {
        maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
        responseMimeType: "application/json",
      },
    });
  });

  it("sends OpenAI text with maximum reasoning and exactly 20,000 output tokens", async () => {
    fetchMock.mockResolvedValueOnce(openAiResponse("Hello back"));

    const result = await callModelText({
      modelId: "gpt-5.6-luna",
      system: "You are concise.",
      messages: [{ role: "user", content: "Hello" }],
    });

    expect(result).toBe("Hello back");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = requestBody(fetchMock.mock.calls[0]);
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer test-openai-key",
    );
    expect(body).toMatchObject({
      model: "gpt-5.6-luna",
      input: [
        { role: "system", content: "You are concise." },
        { role: "user", content: "Hello" },
      ],
      store: false,
      reasoning: { effort: "max" },
      max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
    });
    expect(body).not.toHaveProperty("text");
  });

  it("routes new catalog models to their provider model ids", async () => {
    fetchMock
      .mockResolvedValueOnce(openAiResponse("Terra ready"))
      .mockResolvedValueOnce(openAiResponse("Sol ready"))
      .mockResolvedValueOnce(openAiResponse("Luna ultra ready"))
      .mockResolvedValueOnce(geminiResponse("Gemini 3.7 ready"));

    await callModelText({
      modelId: "gpt-5.6-terra",
      messages: [{ role: "user", content: "Hello" }],
    });
    await callModelText({
      modelId: "gpt-5.6-sol",
      messages: [{ role: "user", content: "Hello" }],
    });
    await callModelText({
      modelId: "gpt-5.6-luna-ultra",
      messages: [{ role: "user", content: "Hello" }],
    });
    await callModelText({
      modelId: "gemini-3.7-flash",
      messages: [{ role: "user", content: "Hello" }],
    });

    expect(requestBody(fetchMock.mock.calls[0]).model).toBe("gpt-5.6-terra");
    expect(requestBody(fetchMock.mock.calls[1]).model).toBe("gpt-5.6-sol");
    expect(requestBody(fetchMock.mock.calls[2]).model).toBe("gpt-5.6-luna");
    expect((fetchMock.mock.calls[3] as [string])[0]).toContain(
      "/models/gemini-3.7-flash:generateContent",
    );
  });

  it("retries invalid OpenAI JSON on the same provider with the same 20,000-token cap", async () => {
    fetchMock
      .mockResolvedValueOnce(openAiResponse('{"unexpected":true}'))
      .mockResolvedValueOnce(openAiResponse('{"answer":"valid"}'));

    const result = await callModelJson<{ answer: string }>({
      modelId: "gpt-5.6-luna",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: ANSWER_SCHEMA,
      decode: isAnswer,
    });

    expect(result).toEqual({ answer: "valid" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const call of fetchMock.mock.calls) {
      const [url] = call as [string, RequestInit];
      const body = requestBody(call);
      expect(url).toBe("https://api.openai.com/v1/responses");
      expect(body).toMatchObject({
        model: "gpt-5.6-luna",
        input: "Return JSON",
        max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
        text: {
          format: {
            type: "json_schema",
            name: "answer",
            strict: true,
            schema: ANSWER_SCHEMA,
          },
        },
      });
    }
  });

  it("retries once when semantic validation rejects otherwise valid JSON", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse('{"answer":"too short"}'))
      .mockResolvedValueOnce(
        geminiResponse('{"answer":"sufficiently detailed answer"}'),
      );

    const result = await callModelJson<{ answer: string }>({
      modelId: "gemini-3.6-flash",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: ANSWER_SCHEMA,
      decode: isAnswer,
      validate: (value) => value.answer.length > 20,
    });

    expect(result).toEqual({ answer: "sufficiently detailed answer" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries decode failures once before throwing invalid_output", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse('{"answer":123}'))
      .mockResolvedValueOnce(geminiResponse('{"answer":456}'));

    await expect(
      callModelJson<{ answer: string }>({
        modelId: "gemini-3.6-flash",
        prompt: "Return JSON",
        schemaName: "answer",
        schema: { type: "object" },
        decode: isAnswer,
      }),
    ).rejects.toMatchObject({
      code: "invalid_output",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("never returns partial Gemini text and throws incomplete after one retry", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse("partial one", "MAX_TOKENS"))
      .mockResolvedValueOnce(geminiResponse("partial two", "MAX_TOKENS"));

    await expect(
      callModelText({
        modelId: "gemini-3.6-flash",
        prompt: "Write a complete answer",
      }),
    ).rejects.toMatchObject({
      code: "incomplete",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.every(
        (call) =>
          (
            requestBody(call).generationConfig as Record<string, unknown>
          ).maxOutputTokens === MAX_MODEL_OUTPUT_TOKENS,
      ),
    ).toBe(true);
  });

  it("never returns partial OpenAI text and throws incomplete after one retry", async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          status: "incomplete",
          incomplete_details: { reason: "max_output_tokens" },
          output_text: "partial one",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          status: "incomplete",
          incomplete_details: { reason: "max_output_tokens" },
          output_text: "partial two",
        }),
      );

    await expect(
      callModelText({
        modelId: "gpt-5.6-luna",
        prompt: "Write a complete answer",
      }),
    ).rejects.toMatchObject({
      code: "incomplete",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.every(
        (call) =>
          requestBody(call).max_output_tokens === MAX_MODEL_OUTPUT_TOKENS,
      ),
    ).toBe(true);
  });

  it("returns usable OpenAI text when allowIncomplete is set", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
        output_text: "Journey 1 is the waitlist.",
      }),
    );

    await expect(
      callModelText({
        modelId: "gpt-5.6-luna",
        prompt: "Write a complete answer",
        allowIncomplete: true,
      }),
    ).resolves.toBe("Journey 1 is the waitlist.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries empty completed Gemini text and returns the second valid output", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse("   "))
      .mockResolvedValueOnce(geminiResponse("Recovered Gemini answer"));

    await expect(
      callModelText({
        modelId: "gemini-3.6-flash",
        prompt: "Write a complete answer",
      }),
    ).resolves.toBe("Recovered Gemini answer");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws invalid_output after two empty completed Gemini outputs", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse(""))
      .mockResolvedValueOnce(geminiResponse("  "));

    await expect(
      callModelText({
        modelId: "gemini-3.6-flash",
        prompt: "Write a complete answer",
      }),
    ).rejects.toMatchObject({
      code: "invalid_output",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries empty completed OpenAI text and returns the second valid output", async () => {
    fetchMock
      .mockResolvedValueOnce(openAiResponse("   "))
      .mockResolvedValueOnce(openAiResponse("Recovered OpenAI answer"));

    await expect(
      callModelText({
        modelId: "gpt-5.6-luna",
        prompt: "Write a complete answer",
      }),
    ).resolves.toBe("Recovered OpenAI answer");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws invalid_output after two empty completed OpenAI outputs", async () => {
    fetchMock
      .mockResolvedValueOnce(openAiResponse(""))
      .mockResolvedValueOnce(openAiResponse("  "));

    await expect(
      callModelText({
        modelId: "gpt-5.6-luna",
        prompt: "Write a complete answer",
      }),
    ).rejects.toMatchObject({
      code: "invalid_output",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry provider failures for text calls", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("rate limited", { status: 429 }),
    );

    await expect(
      callModelText({
        modelId: "gpt-5.6-luna",
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "provider",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps Gemini safety finishes to refusal without returning candidate text", async () => {
    fetchMock.mockResolvedValueOnce(
      geminiResponse("unsafe partial", "SAFETY"),
    );

    await expect(
      callModelText({
        modelId: "gemini-3.6-flash",
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "refusal",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects Gemini candidate text when finishReason is missing without retrying", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        candidates: [
          {
            content: { parts: [{ text: "partial without completion metadata" }] },
          },
        ],
      }),
    );

    const promise = callModelText({
      modelId: "gemini-3.6-flash",
      prompt: "Hello",
    });

    await expect(promise).rejects.toBeInstanceOf(ModelClientError);
    await expect(promise).rejects.toMatchObject({
      code: "provider",
      message: "Gemini did not complete the request.",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps OpenAI refusal content to refusal without retrying", async () => {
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

    await expect(
      callModelText({
        modelId: "gpt-5.6-luna",
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "refusal",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed Gemini success envelopes as provider errors", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [null] },
          },
        ],
      }),
    );

    await expect(
      callModelText({
        modelId: "gemini-3.6-flash",
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "provider",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed OpenAI success envelopes as provider errors", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        status: "completed",
        output: [null],
      }),
    );

    await expect(
      callModelText({
        modelId: "gpt-5.6-luna",
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "provider",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps OpenAI content-filter incompletes to refusal without retrying", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        status: "incomplete",
        incomplete_details: { reason: "content_filter" },
        output_text: "filtered partial",
        output: [],
      }),
    );

    await expect(
      callModelText({
        modelId: "gpt-5.6-luna",
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "refusal",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws configuration before fetch when the selected provider key is missing", async () => {
    delete process.env.GEMINI_API_KEY;

    const promise = callModelText({
      modelId: "gemini-3.6-flash",
      prompt: "Hello",
    });

    await expect(promise).rejects.toBeInstanceOf(ModelClientError);
    await expect(promise).rejects.toMatchObject({
      code: "configuration",
      message: "GEMINI_API_KEY is not configured.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects unsupported models before selecting a provider", async () => {
    await expect(
      callModelText({
        modelId: "unsupported-model" as AppModelId,
        prompt: "Hello",
      }),
    ).rejects.toMatchObject({
      code: "configuration",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws invalid_output after two malformed JSON responses", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse("not json"))
      .mockResolvedValueOnce(geminiResponse("still not json"));

    await expect(
      callModelJson({
        modelId: "gemini-3.6-flash",
        prompt: "Return JSON",
        schemaName: "answer",
        schema: ANSWER_SCHEMA,
      }),
    ).rejects.toMatchObject({
      code: "invalid_output",
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["$ref", { $ref: "#/$defs/answer" }],
    [
      "nested format",
      {
        type: "object",
        properties: {
          answer: { type: "string", format: "uri" },
        },
      },
    ],
    ["uniqueItems", { type: "array", uniqueItems: true }],
    [
      "schema-valued additionalProperties",
      {
        type: "object",
        additionalProperties: { type: "string" },
      },
    ],
    ["multipleOf", { type: "number", multipleOf: 2 }],
  ])("rejects unsupported schema keyword %s before fetch", async (_, schema) => {
    await expect(
      callModelJson({
        modelId: "gemini-3.6-flash",
        prompt: "Return JSON",
        schemaName: "unsupported",
        schema,
      }),
    ).rejects.toMatchObject({
      code: "configuration",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const SCREENSHOT = {
    mimeType: "image/png" as const,
    data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  };

  it("sends Gemini inline image bytes with the user turn", async () => {
    fetchMock.mockResolvedValueOnce(geminiResponse("The button is too small."));

    await callModelText({
      modelId: "gemini-3.6-flash",
      messages: [
        {
          role: "user",
          content: "What do you think of this screen?",
          images: [SCREENSHOT],
        },
      ],
    });

    const body = requestBody(fetchMock.mock.calls[0]);
    expect(body.contents).toEqual([
      {
        role: "user",
        parts: [
          { inline_data: { mime_type: "image/png", data: SCREENSHOT.data } },
          { text: "What do you think of this screen?" },
        ],
      },
    ]);
  });

  it("sends OpenAI input_image bytes and allows an image-only turn", async () => {
    fetchMock.mockResolvedValueOnce(openAiResponse("I can see the checkout."));

    await callModelText({
      modelId: "gpt-5.6-luna",
      messages: [{ role: "user", content: "", images: [SCREENSHOT] }],
    });

    const body = requestBody(fetchMock.mock.calls[0]);
    expect(body.input).toEqual([
      {
        role: "user",
        content: [
          {
            type: "input_image",
            image_url: `data:image/png;base64,${SCREENSHOT.data}`,
          },
        ],
      },
    ]);
  });

  it("attaches images to Gemini and OpenAI JSON prompts", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResponse('{"answer":"ok"}'))
      .mockResolvedValueOnce(openAiResponse('{"answer":"ok"}'));

    await callModelJson({
      modelId: "gemini-3.6-flash",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: ANSWER_SCHEMA,
      images: [SCREENSHOT],
    });
    await callModelJson({
      modelId: "gpt-5.6-luna",
      prompt: "Return JSON",
      schemaName: "answer",
      schema: ANSWER_SCHEMA,
      images: [SCREENSHOT],
    });

    const geminiBody = requestBody(fetchMock.mock.calls[0]);
    expect(geminiBody.contents).toEqual([
      {
        role: "user",
        parts: [
          { inline_data: { mime_type: "image/png", data: SCREENSHOT.data } },
          { text: "Return JSON" },
        ],
      },
    ]);

    const openAiBody = requestBody(fetchMock.mock.calls[1]);
    expect(openAiBody.input).toEqual([
      {
        role: "user",
        content: [
          { type: "input_text", text: "Return JSON" },
          {
            type: "input_image",
            image_url: `data:image/png;base64,${SCREENSHOT.data}`,
          },
        ],
      },
    ]);
  });
});
