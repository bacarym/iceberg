import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { callGemini } from "./gemini-client";

function makeResponse(obj: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(obj), { status: 200, ...init });
}

function makeCandidateResponse(text: string): Response {
  return makeResponse({
    candidates: [{ content: { parts: [{ text }] } }],
  });
}

function readBody(call: unknown): {
  url: string;
  body: {
    contents: Array<{ role: string; parts: Array<{ text: string }> }>;
    generationConfig: {
      temperature: number;
      maxOutputTokens: number;
      responseMimeType: string;
    };
  };
} {
  const [url, init] = call as [string, RequestInit];
  const body = JSON.parse(init.body as string);
  return { url, body };
}

describe("callGemini", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const originalModelEnv = process.env.GEMINI_MODEL;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    if (originalModelEnv === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = originalModelEnv;
  });

  it("returns the candidate text on happy path", async () => {
    fetchMock.mockResolvedValueOnce(makeCandidateResponse('{"ok":true}'));

    const out = await callGemini({ apiKey: "k", prompt: "hello" });

    expect(out).toBe('{"ok":true}');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("prepends the strict-JSON prefix when strictHint is true", async () => {
    fetchMock.mockResolvedValueOnce(makeCandidateResponse("ok"));

    await callGemini({ apiKey: "k", prompt: "USER PROMPT BODY", strictHint: true });

    const { body } = readBody(fetchMock.mock.calls[0]);
    const sent = body.contents[0].parts[0].text;
    expect(sent.startsWith("REPLY WITH ONLY VALID JSON AND NOTHING ELSE")).toBe(true);
    expect(sent).toContain("USER PROMPT BODY");
  });

  it("does NOT prepend the strict-JSON prefix by default", async () => {
    fetchMock.mockResolvedValueOnce(makeCandidateResponse("ok"));

    await callGemini({ apiKey: "k", prompt: "USER PROMPT BODY" });

    const { body } = readBody(fetchMock.mock.calls[0]);
    const sent = body.contents[0].parts[0].text;
    expect(sent).toBe("USER PROMPT BODY");
  });

  it("throws 'Gemini HTTP ${status}: ${body}' on non-2xx response", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("rate limit exceeded", { status: 429 }),
    );

    await expect(callGemini({ apiKey: "k", prompt: "p" })).rejects.toThrow(
      "Gemini HTTP 429: rate limit exceeded",
    );
  });

  it("returns empty string when candidates is missing or malformed", async () => {
    fetchMock.mockResolvedValueOnce(makeResponse({}));
    const out1 = await callGemini({ apiKey: "k", prompt: "p" });
    expect(out1).toBe("");

    fetchMock.mockResolvedValueOnce(makeResponse({ candidates: [] }));
    const out2 = await callGemini({ apiKey: "k", prompt: "p" });
    expect(out2).toBe("");

    fetchMock.mockResolvedValueOnce(
      makeResponse({ candidates: [{ content: { parts: [{}] } }] }),
    );
    const out3 = await callGemini({ apiKey: "k", prompt: "p" });
    expect(out3).toBe("");
  });

  it("sends default temperature, maxOutputTokens, model, and responseMimeType", async () => {
    delete process.env.GEMINI_MODEL;
    fetchMock.mockResolvedValueOnce(makeCandidateResponse("ok"));

    await callGemini({ apiKey: "my-key", prompt: "p" });

    const { url, body } = readBody(fetchMock.mock.calls[0]);
    expect(url).toContain("gemini-2.0-flash:generateContent");
    expect(url).toContain("key=my-key");
    expect(body.generationConfig.temperature).toBe(0.4);
    expect(body.generationConfig.maxOutputTokens).toBe(4000);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
  });

  it("uses GEMINI_MODEL env var for default model", async () => {
    process.env.GEMINI_MODEL = "gemini-1.5-pro";
    fetchMock.mockResolvedValueOnce(makeCandidateResponse("ok"));

    await callGemini({ apiKey: "k", prompt: "p" });

    const { url } = readBody(fetchMock.mock.calls[0]);
    expect(url).toContain("gemini-1.5-pro:generateContent");
  });

  it("respects temperature/maxOutputTokens/model/responseMimeType overrides", async () => {
    fetchMock.mockResolvedValueOnce(makeCandidateResponse("ok"));

    await callGemini({
      apiKey: "k",
      prompt: "p",
      temperature: 0.6,
      maxOutputTokens: 1500,
      model: "gemini-custom",
      responseMimeType: "text/plain",
    });

    const { url, body } = readBody(fetchMock.mock.calls[0]);
    expect(url).toContain("gemini-custom:generateContent");
    expect(body.generationConfig.temperature).toBe(0.6);
    expect(body.generationConfig.maxOutputTokens).toBe(1500);
    expect(body.generationConfig.responseMimeType).toBe("text/plain");
  });
});
