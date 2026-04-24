import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "./route";
import type { ProductSpec } from "@/types";

const mockSpec: ProductSpec = {
  strategy: { customer: "B2C", problem: "P", businessModel: "Aff", successMetric: "M" },
  userExperience: { trigger: "T", format: "Widget", tracking: "I" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "A", roiProof: "R" },
};

const validArray = [
  {
    featureId: "f1",
    title: "As a user I want X so that Y",
    acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
    priority: "P0",
  },
  {
    featureId: "f2",
    title: "As a user I want Z so that W",
    acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
    priority: "P1",
  },
];

function geminiResp(payload: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
    { status: 200 },
  );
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
        mvpFeatures: [
          { id: "f1", title: "F1", priority: "P0", description: "d" },
          { id: "f2", title: "F2", priority: "P1", description: "d" },
        ],
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.backlog.stories).toHaveLength(2);
  });

  it("retries once with stricter prompt then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResp("garbage"))
      .mockResolvedValueOnce(geminiResp(validArray));
    const res = await POST(
      req({ projectId: "p1", projectName: "T", productSpec: mockSpec, mvpFeatures: [] }),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 500 when both attempts fail", async () => {
    fetchMock.mockImplementation(() => geminiResp("garbage"));
    const res = await POST(
      req({ projectId: "p1", projectName: "T", productSpec: mockSpec, mvpFeatures: [] }),
    );
    expect(res.status).toBe(500);
  });

  it("returns 400 on missing projectId or productSpec", async () => {
    const res = await POST(req({ projectName: "T" }));
    expect(res.status).toBe(400);
  });
});
