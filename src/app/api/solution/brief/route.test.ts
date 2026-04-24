import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "./route";
import type { ProductSpec } from "@/types";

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
      candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }],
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
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  const validPayload = {
    executiveSummary: "A summary.",
    personas: [{ name: "N", description: "D", painPoints: [], goals: [] }],
    problemEvidence: { problem: "P", intensity: 7, mentions: 20, sources: 5 },
    solutionOverview: "Overview.",
    mvpFeatures: [{ id: "f", title: "T", priority: "P0", description: "D" }],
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
      makeRequest({ projectId: "p1", projectName: "Test", productSpec: mockSpec }),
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
          JSON.stringify({ candidates: [{ content: { parts: [{ text: "not json at all" }] } }] }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(makeGeminiResponse(validPayload));

    const res = await POST(
      makeRequest({ projectId: "p1", projectName: "Test", productSpec: mockSpec }),
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 500 after retry also fails", async () => {
    fetchMock.mockImplementation(
      () =>
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: "still not json" }] } }] }),
          { status: 200 },
        ),
    );

    const res = await POST(
      makeRequest({ projectId: "p1", projectName: "Test", productSpec: mockSpec }),
    );

    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBeTruthy();
  });

  it("returns 400 when projectId or productSpec missing", async () => {
    const res = await POST(makeRequest({ projectName: "Test" }));
    expect(res.status).toBe(400);
  });

  it("returns 500 when GEMINI_API_KEY missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await POST(
      makeRequest({ projectId: "p1", projectName: "T", productSpec: mockSpec }),
    );
    expect(res.status).toBe(500);
  });
});
