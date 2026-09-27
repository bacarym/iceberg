import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ResearchModelError } from "@/lib/research/research-llm-client";

const mocks = vi.hoisted(() => ({
  generatePlan: vi.fn(),
  writeRun: vi.fn(),
  maybeCleanup: vi.fn(),
}));

vi.mock("@/lib/research/planner", () => ({
  generatePlan: mocks.generatePlan,
}));
vi.mock("@/lib/research/run-store", () => ({
  writeRun: mocks.writeRun,
}));
vi.mock("@/lib/research/cleanup-scheduler", () => ({
  maybeCleanup: mocks.maybeCleanup,
}));

import { POST } from "./route";

function request(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/research/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/research/plan", () => {
  beforeEach(() => {
    mocks.generatePlan.mockReset();
    mocks.writeRun.mockReset();
    mocks.maybeCleanup.mockReset();
  });

  it("forwards explicit sources and disables fallback unless explicitly enabled", async () => {
    mocks.generatePlan.mockResolvedValue({ id: "run-selected" });
    const response = await POST(request({
      projectId: "project-1", topic: "US app ideas", mode: "deep",
      allowedSources: ["apify-reddit", "apify-tiktok"],
    }));
    expect(response.status).toBe(200);
    expect(mocks.generatePlan).toHaveBeenCalledWith(expect.objectContaining({
      allowedSources: ["apify-reddit", "apify-tiktok"], allowWebFallback: false,
    }));
  });

  it.each([
    { allowedSources: [] },
    { allowedSources: null },
    { allowedSources: ["apify-reddit", "apify-reddit"] },
    { allowedSources: ["unlisted-platform"] },
    { allowedSources: "apify-reddit" },
    { allowedSources: ["apify-tiktok"], mode: "quick" },
    { allowedSources: ["apify-reddit"], allowWebFallback: "yes" },
  ])("rejects invalid source choices before planning: %j", async (selection) => {
    mocks.generatePlan.mockResolvedValue({ id: "run-invalid" });
    const response = await POST(request({
      projectId: "project-1", topic: "US app ideas", mode: "deep", ...selection,
    }));
    expect(response.status).toBe(400);
    expect(mocks.generatePlan).not.toHaveBeenCalled();
    expect(mocks.writeRun).not.toHaveBeenCalled();
  });

  it("requires a whitelisted model and forwards it to the planner", async () => {
    mocks.generatePlan.mockResolvedValue({
      id: "run-1",
      modelId: "gpt-5.6-luna",
    });

    const response = await POST(
      request({
        projectId: "project-1",
        topic: "hardware wallet complaints",
        mode: "deep",
        modelId: "gpt-5.6-luna",
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.generatePlan).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: "gpt-5.6-luna" }),
    );
    expect(mocks.writeRun).toHaveBeenCalledTimes(1);
  });

  it("forwards valid screenshots to the planner and rejects a gif", async () => {
    mocks.generatePlan.mockResolvedValue({
      id: "run-images",
      modelId: "gpt-5.6-luna",
    });
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    const ok = await POST(
      request({
        projectId: "project-1",
        topic: "hardware wallet complaints",
        images: [{ mimeType: "image/png", data: png }],
      }),
    );
    expect(ok.status).toBe(200);
    expect(mocks.generatePlan).toHaveBeenCalledWith(
      expect.objectContaining({
        images: [{ mimeType: "image/png", data: png }],
      }),
    );

    mocks.generatePlan.mockClear();
    const bad = await POST(
      request({
        projectId: "project-1",
        topic: "hardware wallet complaints",
        images: [{ mimeType: "image/gif", data: png }],
      }),
    );
    expect(bad.status).toBe(400);
    expect(mocks.generatePlan).not.toHaveBeenCalled();
  });

  it("defaults a legacy request without modelId to Luna before persistence", async () => {
    mocks.generatePlan.mockResolvedValue({
      id: "run-legacy",
      modelId: "gpt-5.6-luna",
    });

    const response = await POST(
      request({
        projectId: "project-1",
        topic: "legacy topic",
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.generatePlan).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: "gpt-5.6-luna" }),
    );
    expect(mocks.writeRun).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: "gpt-5.6-luna" }),
    );
  });

  it.each([null, "gemini-2.0-flash", "custom-model"])(
    "rejects unsupported model id %s",
    async (modelId) => {
      const response = await POST(
        request({
          projectId: "project-1",
          topic: "topic",
          modelId,
        }),
      );

      expect(response.status).toBe(400);
      expect(mocks.generatePlan).not.toHaveBeenCalled();
      expect(mocks.writeRun).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      name: "non-string projectId",
      body: { projectId: 42, topic: "topic", mode: "deep" },
    },
    {
      name: "blank projectId",
      body: { projectId: "   ", topic: "topic", mode: "deep" },
    },
    {
      name: "non-string topic",
      body: { projectId: "project-1", topic: false, mode: "deep" },
    },
    {
      name: "blank topic",
      body: { projectId: "project-1", topic: "  ", mode: "deep" },
    },
    {
      name: "unsupported mode",
      body: { projectId: "project-1", topic: "topic", mode: "turbo" },
    },
    {
      name: "non-string context",
      body: {
        projectId: "project-1",
        topic: "topic",
        mode: "quick",
        context: 42,
      },
    },
    { name: "non-object body", body: null },
  ])("rejects malformed plan body: $name", async ({ body }) => {
    mocks.generatePlan.mockResolvedValue({
      id: "run-invalid",
      modelId: "gpt-5.6-luna",
    });

    const response = await POST(request(body));

    expect(response.status).toBe(400);
    expect(mocks.generatePlan).not.toHaveBeenCalled();
    expect(mocks.writeRun).not.toHaveBeenCalled();
  });

  it("maps missing provider configuration to 503", async () => {
    mocks.generatePlan.mockRejectedValue(
      new ResearchModelError(
        "OPENAI_API_KEY is not configured.",
        "configuration",
      ),
    );

    const response = await POST(
      request({
        projectId: "project-1",
        topic: "topic",
        modelId: "gpt-5.6-luna",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error).toBe("OPENAI_API_KEY is not configured.");
  });

  it("maps provider and structured-output failures to 502", async () => {
    mocks.generatePlan.mockRejectedValue(
      new ResearchModelError(
        "The selected model returned invalid structured output.",
        "invalid_output",
      ),
    );

    const response = await POST(
      request({
        projectId: "project-1",
        topic: "topic",
        modelId: "gemini-3.6-flash",
      }),
    );

    expect(response.status).toBe(502);
  });
});
