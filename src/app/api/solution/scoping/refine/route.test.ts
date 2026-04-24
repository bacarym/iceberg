import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "./route";
import type { BacklogStory, ProductSpec } from "@/types";

const mockSpec: ProductSpec = {
  strategy: { customer: "B2C", problem: "P", businessModel: "A", successMetric: "M" },
  userExperience: { trigger: "T", format: "W", tracking: "I" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "A", roiProof: "R" },
};

const mockStory: BacklogStory = {
  id: "story_1",
  title: "As a user I want X so that Y",
  acceptanceCriteria: [{ id: "ac_1", given: "G", when: "W", then: "T" }],
  priority: "P0",
};

function geminiResp(obj: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }],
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
      req({ action: "regenerate-ac", projectId: "p1", story: mockStory, context: { productSpec: mockSpec } }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stories).toHaveLength(1);
    expect(data.stories[0].acceptanceCriteria).toHaveLength(2);
    expect(data.stories[0].id).toBe("story_1");
  });

  it("split returns 2 stories with new IDs", async () => {
    fetchMock.mockResolvedValueOnce(
      geminiResp([
        { title: "Story A", priority: "P0", acceptanceCriteria: [{ given: "G", when: "W", then: "T" }] },
        { title: "Story B", priority: "P0", acceptanceCriteria: [{ given: "G", when: "W", then: "T" }] },
      ]),
    );
    const res = await POST(
      req({ action: "split", projectId: "p1", story: mockStory, context: { productSpec: mockSpec } }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stories).toHaveLength(2);
    expect(data.stories[0].id).not.toBe("story_1");
  });

  it("refine-title returns story with new title", async () => {
    fetchMock.mockResolvedValueOnce(geminiResp({ title: "Clearer title" }));
    const res = await POST(
      req({ action: "refine-title", projectId: "p1", story: mockStory, context: { productSpec: mockSpec } }),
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

  it("retries once on invalid JSON then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: "garbage" }] } }] }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(geminiResp({ title: "Better" }));

    const res = await POST(
      req({ action: "refine-title", projectId: "p1", story: mockStory, context: { productSpec: mockSpec } }),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 500 when both attempts fail to produce valid JSON", async () => {
    fetchMock.mockImplementation(
      () =>
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: "still garbage" }] } }] }),
          { status: 200 },
        ),
    );
    const res = await POST(
      req({ action: "regenerate-ac", projectId: "p1", story: mockStory, context: { productSpec: mockSpec } }),
    );
    expect(res.status).toBe(500);
  });
});
