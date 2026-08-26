import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { ResearchRun } from "@/types";

const mocks = vi.hoisted(() => ({
  readRun: vi.fn(),
  maybeCleanup: vi.fn(),
}));

vi.mock("@/lib/research/run-store", () => ({
  readRun: mocks.readRun,
}));
vi.mock("@/lib/research/cleanup-scheduler", () => ({
  maybeCleanup: mocks.maybeCleanup,
}));

import { GET } from "./route";

const validRun: ResearchRun = {
  id: "run-1",
  projectId: "project-1",
  topic: "wallet problems",
  mode: "deep",
  modelId: "gpt-5.6-luna",
  status: "running",
  agents: [],
  estimatedCostUsd: 0.1,
  createdAt: "2026-08-21T12:00:00.000Z",
};

const validResult = {
  itemsCount: 1,
  durationMs: 250,
  costEstimateUsd: 0.01,
  items: [
    {
      title: "Wallet complaint",
      url: "https://example.com/wallet",
      content: "A sourced complaint",
      author: "customer",
      score: 12,
      timestamp: "2026-08-21T11:00:00.000Z",
      domain: "example.com",
      sourceId: "tavily",
      meta: { language: "en" },
    },
  ],
  analysis: {
    keyProblems: ["Recovery is confusing"],
    userQuotes: [
      {
        text: "I cannot recover my wallet",
        url: "https://example.com/wallet",
        author: "customer",
        score: 12,
      },
    ],
    patterns: ["recovery"],
    intensity: 8,
    summary: "Recovery creates repeated confusion.",
    tiktokInterpretation: {
      interpreted: ["The topic gets attention."],
      contradictions: [],
      limitations: ["Conversion is unknown."],
      toTest: "Run a purchase-intent test.",
    },
  },
  tiktokSignalFacts: {
    nativeMetricsAvailable: true,
    partial: false,
    videosObserved: 4,
    independentCreators: 3,
    commentsObserved: 20,
    observed: ["Multiple creators repeat the problem."],
    strongestVideoUrls: ["https://tiktok.com/video/1"],
    evidenceLevel: "established",
  },
  warnings: ["One source was rate limited."],
  error: "A recoverable source error",
  fallbackUsed: "tavily",
};

const validAgent = {
  id: "agent-1",
  agentDefId: "generic-web",
  name: "Web",
  emoji: "🌐",
  sourceId: "tavily",
  query: "wallet problems",
  focus: "complaints",
  status: "done",
  result: validResult,
  addedAt: "2026-08-21T12:00:00.000Z",
};

const validProblem = {
  problem: "Recovery is confusing",
  intensity: 8,
  mentions: 12,
  evidence: "Repeated complaints across sources.",
  quote: "I cannot recover my wallet",
  solutions: ["Guide recovery step by step."],
  citedAgentIds: ["agent-1"],
  citedUrls: ["https://example.com/wallet"],
};

const validReport = {
  report: "# Wallet recovery",
  title: "Wallet recovery",
  agents: [
    {
      name: "Web",
      emoji: "🌐",
      sourceId: "tavily",
      sourcesCount: 1,
      analysis: {
        intensity: 8,
        summary: "Recovery creates repeated confusion.",
      },
    },
  ],
  insights: ["Recovery guidance is missing."],
  topProblems: [validProblem],
  tiktokAssessment: {
    ...validResult.tiktokSignalFacts,
    interpreted: ["The topic gets attention."],
    contradictions: [],
    limitations: ["Conversion is unknown."],
    toTest: "Run a purchase-intent test.",
  },
  stats: {
    totalSources: 1,
    totalTimeMs: 250,
    agentCount: 1,
  },
  completedAt: "2026-08-21T12:01:00.000Z",
};

const validNestedRun = {
  ...validRun,
  status: "done",
  agents: [validAgent],
  archivedAgents: [validAgent],
  report: validReport,
  actualCostUsd: 0.01,
  estimatedDurationSec: 30,
  completedAt: "2026-08-21T12:01:00.000Z",
  error: "A recoverable run error",
};

function getRun(runId = validRun.id) {
  return GET(
    new NextRequest(`http://localhost/api/research/run/${runId}`),
    { params: Promise.resolve({ runId }) },
  );
}

describe("GET /api/research/run/[runId]", () => {
  beforeEach(() => {
    mocks.readRun.mockReset();
    mocks.maybeCleanup.mockReset();
  });

  it("returns a valid persisted run", async () => {
    mocks.readRun.mockResolvedValue(validRun);

    const response = await getRun();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(validRun);
  });

  it("returns a fully populated valid persisted run", async () => {
    mocks.readRun.mockResolvedValue(validNestedRun);

    const response = await getRun();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(validNestedRun);
  });

  it.each([
    {
      name: "non-string result warning",
      persisted: {
        ...validNestedRun,
        agents: [
          {
            ...validAgent,
            result: {
              ...validResult,
              warnings: ["ok", { secret: "raw secret file content" }],
            },
          },
        ],
      },
    },
    {
      name: "invalid result numeric field",
      persisted: {
        ...validNestedRun,
        agents: [
          {
            ...validAgent,
            result: {
              ...validResult,
              itemsCount: "raw secret file content",
            },
          },
        ],
      },
    },
    {
      name: "invalid result item source metadata",
      persisted: {
        ...validNestedRun,
        agents: [
          {
            ...validAgent,
            result: {
              ...validResult,
              items: [
                {
                  ...validResult.items[0],
                  sourceId: "raw secret file content",
                },
              ],
            },
          },
        ],
      },
    },
    {
      name: "invalid result analysis and error types",
      persisted: {
        ...validNestedRun,
        agents: [
          {
            ...validAgent,
            result: {
              ...validResult,
              analysis: {
                ...validResult.analysis,
                patterns: ["ok", 42],
              },
              error: { secret: "raw secret file content" },
            },
          },
        ],
      },
    },
    {
      name: "invalid TikTok signal facts",
      persisted: {
        ...validNestedRun,
        agents: [
          {
            ...validAgent,
            result: {
              ...validResult,
              tiktokSignalFacts: {
                ...validResult.tiktokSignalFacts,
                videosObserved: "raw secret file content",
              },
            },
          },
        ],
      },
    },
    {
      name: "invalid report agent and stats fields",
      persisted: {
        ...validNestedRun,
        report: {
          ...validReport,
          agents: [
            {
              ...validReport.agents[0],
              sourcesCount: "raw secret file content",
            },
          ],
          stats: {
            ...validReport.stats,
            totalSources: "raw secret file content",
          },
        },
      },
    },
    {
      name: "invalid report top problem",
      persisted: {
        ...validNestedRun,
        report: {
          ...validReport,
          topProblems: [
            {
              ...validProblem,
              intensity: "raw secret file content",
            },
          ],
        },
      },
    },
    {
      name: "invalid report TikTok assessment",
      persisted: {
        ...validNestedRun,
        report: {
          ...validReport,
          tiktokAssessment: {
            ...validReport.tiktokAssessment,
            limitations: ["ok", 42],
          },
        },
      },
    },
    {
      name: "non-string run error",
      persisted: {
        ...validNestedRun,
        error: { secret: "raw secret file content" },
      },
    },
    {
      name: "malformed archived agent result",
      persisted: {
        ...validNestedRun,
        archivedAgents: [
          {
            ...validAgent,
            result: {
              ...validResult,
              warnings: "raw secret file content",
            },
          },
        ],
      },
    },
  ])(
    "rejects $name without exposing persisted content",
    async ({ persisted }) => {
      mocks.readRun.mockResolvedValue(persisted);

      const response = await getRun();
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body).toEqual({
        error: "Stored research run is corrupted.",
      });
      expect(JSON.stringify(body)).not.toContain("raw secret file content");
    },
  );

  it.each([
    {
      name: "invalid runtime shape",
      persisted: {
        ...validRun,
        status: "running",
        agents: "raw secret file content",
      },
    },
    {
      name: "mismatched persisted id",
      persisted: {
        ...validRun,
        id: "another-run",
        error: "raw secret file content",
      },
    },
  ])("returns a stable corruption error for $name", async ({ persisted }) => {
    mocks.readRun.mockResolvedValue(persisted);

    const response = await getRun();
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: "Stored research run is corrupted.",
    });
    expect(JSON.stringify(body)).not.toContain("raw secret file content");
  });

  it("normalizes invalid JSON read failures into the same corruption error", async () => {
    mocks.readRun.mockRejectedValue(
      new SyntaxError("Unexpected token: raw secret file content"),
    );

    const response = await getRun();
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      error: "Stored research run is corrupted.",
    });
    expect(JSON.stringify(body)).not.toContain("raw secret file content");
  });
});
