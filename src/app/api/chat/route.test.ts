import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { MAX_MODEL_OUTPUT_TOKENS } from "@/lib/llm/models";
import { GET, POST } from "./route";

function discoveryOutput(message: string) {
  return JSON.stringify({ message, discovery: {
    stage: "clarifying", brief: "", recommendedSources: [], selectedSources: [], allowWebFallback: false,
  } });
}

function makeGeminiResponse(text: string, finishReason = "STOP") {
  text = discoveryOutput(text);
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
  text = discoveryOutput(text);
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

function makeRequest(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function getRequestBody(
  fetchMock: ReturnType<typeof vi.fn>,
  callIndex: number,
): Record<string, unknown> {
  const [, init] = fetchMock.mock.calls[callIndex] as [string, RequestInit];
  return JSON.parse(init.body as string) as Record<string, unknown>;
}

describe("POST /api/chat", () => {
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

  const chatBody = {
    messages: [{ role: "user", content: "Tell me about Ledger ecommerce" }],
    phase: "ideation",
  };

  it("reports configuration for the provider-neutral default model", async () => {
    expect((await (await GET()).json()).hasApiKey).toBe(true);

    delete process.env.OPENAI_API_KEY;
    expect((await (await GET()).json()).hasApiKey).toBe(false);

    process.env.OPENAI_API_KEY = "   ";
    expect((await (await GET()).json()).hasApiKey).toBe(false);
  });

  it("uses the selected Luna model with the universal output cap", async () => {
    fetchMock.mockResolvedValueOnce(
      makeOpenAiResponse("Here is a helpful coaching reply."),
    );

    const res = await POST(
      makeRequest({ ...chatBody, modelId: "gpt-5.6-luna" }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.message).toBe("Here is a helpful coaching reply.");
    expect(data._debug.model).toBe("gpt-5.6-luna");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = getRequestBody(fetchMock, 0);
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(body).toMatchObject({
      model: "gpt-5.6-luna",
      max_output_tokens: MAX_MODEL_OUTPUT_TOKENS,
      reasoning: { effort: "max" },
      store: false,
    });
  });

  it("uses the selected Gemini model with system context and multi-turn messages", async () => {
    fetchMock.mockResolvedValueOnce(makeGeminiResponse("Gemini reply."));

    const res = await POST(
      makeRequest({
        modelId: "gemini-3.6-flash",
        topic: "Creator workflows",
        phase: "ideation",
        messages: [
          { role: "user", content: "I want to help creators." },
          { role: "assistant", content: "Which creators?" },
          { role: "user", content: "Video creators." },
        ],
      }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data._debug.model).toBe("gemini-3.6-flash");
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = getRequestBody(fetchMock, 0);
    expect(url).toContain(
      "/models/gemini-3.6-flash:generateContent",
    );
    expect(body.contents).toEqual([
      { role: "user", parts: [{ text: "I want to help creators." }] },
      { role: "model", parts: [{ text: "Which creators?" }] },
      { role: "user", parts: [{ text: "Video creators." }] },
    ]);
    expect(body.systemInstruction).toMatchObject({
      parts: [{ text: expect.stringContaining("CURRENT CONTEXT") }],
    });
    expect(body.generationConfig).toMatchObject({
      temperature: 0.7,
      maxOutputTokens: MAX_MODEL_OUTPUT_TOKENS,
      responseMimeType: "application/json",
    });
  });

  it("defaults legacy requests without a model to Luna Max", async () => {
    fetchMock.mockResolvedValueOnce(makeOpenAiResponse("Legacy reply."));

    const res = await POST(makeRequest(chatBody));

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data._debug.model).toBe("gpt-5.6-luna");
    expect(getRequestBody(fetchMock, 0).model).toBe("gpt-5.6-luna");
  });

  it("rejects an invalid explicit model before calling a provider", async () => {
    const res = await POST(
      makeRequest({ ...chatBody, modelId: "unsupported-model" }),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).message).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 502 without partial text when Luna is incomplete twice", async () => {
    fetchMock
      .mockResolvedValueOnce(makeOpenAiResponse("Partial one", "incomplete"))
      .mockResolvedValueOnce(makeOpenAiResponse("Partial two", "incomplete"));

    const res = await POST(
      makeRequest({ ...chatBody, modelId: "gpt-5.6-luna" }),
    );

    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.error).toBeTruthy();
    expect(data.message).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      fetchMock.mock.calls.every(
        (_, index) =>
          getRequestBody(fetchMock, index).max_output_tokens ===
          MAX_MODEL_OUTPUT_TOKENS,
      ),
    ).toBe(true);
  });

  it("maps missing provider configuration to 503", async () => {
    delete process.env.OPENAI_API_KEY;

    const res = await POST(
      makeRequest({ ...chatBody, modelId: "gpt-5.6-luna" }),
    );

    expect(res.status).toBe(503);
    expect((await res.json()).message).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("forwards screenshot bytes to Gemini and rejects a gif", async () => {
    fetchMock.mockResolvedValueOnce(makeGeminiResponse("The CTA is too weak."));
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    const ok = await POST(
      makeRequest({
        modelId: "gemini-3.6-flash",
        phase: "ideation",
        messages: [
          {
            role: "user",
            content: "What do you think?",
            images: [{ mimeType: "image/png", data: png }],
          },
        ],
      }),
    );
    expect(ok.status).toBe(200);
    expect(getRequestBody(fetchMock, 0).contents).toEqual([
      {
        role: "user",
        parts: [
          { inline_data: { mime_type: "image/png", data: png } },
          { text: "What do you think?" },
        ],
      },
    ]);

    const bad = await POST(
      makeRequest({
        ...chatBody,
        messages: [
          {
            role: "user",
            content: "Look",
            images: [{ mimeType: "image/gif", data: png }],
          },
        ],
      }),
    );
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("Use PNG, JPG, or WEBP images.");
  });

  it("maps provider failures to 502", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("rate limited", { status: 429 }),
    );

    const res = await POST(
      makeRequest({ ...chatBody, modelId: "gpt-5.6-luna" }),
    );

    expect(res.status).toBe(502);
    expect((await res.json()).message).toBeUndefined();
  });
});
