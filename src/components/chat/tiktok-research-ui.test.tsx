import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createCatalogTikTokQueryPlan } from "@/lib/research/tiktok-query-plan";
import type { ResearchRun, TikTokAssessment } from "@/types";
import { ResearchPlanEditor } from "./research-plan-editor";
import { ResearchRunning } from "./research-running";
import { ResearchSummary } from "./research-summary";

vi.mock("@/store/project-store", () => ({
  useProjectStore: (selector: (state: { setPhase: ReturnType<typeof vi.fn> }) => unknown) =>
    selector({ setPhase: vi.fn() }),
}));

const assessment: TikTokAssessment = {
  nativeMetricsAvailable: true,
  partial: false,
  videosObserved: 8,
  independentCreators: 4,
  commentsObserved: 24,
  observed: ["Four creators independently repeat the same workaround."],
  strongestVideoUrls: ["https://www.tiktok.com/@creator/video/1"],
  evidenceLevel: "emerging",
  interpreted: ["Attention is growing around this workaround."],
  contradictions: ["No purchase behavior was observed."],
  limitations: ["Only public TikTok evidence is available."],
  toTest: "Run a landing-page intent test.",
};

function makeTikTokRun(status: ResearchRun["status"] = "draft"): ResearchRun {
  return {
    id: "run-tiktok",
    projectId: "project-1",
    topic: "budgeting apps",
    mode: "deep",
    modelId: "gemini-3.6-flash",
    status,
    agents: [
      {
        id: "agent-tiktok",
        agentDefId: "tiktok-signal-intelligence",
        name: "TikTok Signal Intelligence",
        emoji: "🎵",
        sourceId: "apify-tiktok",
        query: "budgeting apps",
        focus: "Detect repeated TikTok attention signals",
        tiktokQueryPlan: createCatalogTikTokQueryPlan("budgeting apps"),
        status: status === "running" ? "running" : "pending",
        addedAt: "2026-08-21T12:00:00.000Z",
      },
    ],
    estimatedCostUsd: 5,
    createdAt: "2026-08-21T12:00:00.000Z",
  };
}

describe("TikTok research UI", () => {
  it("shows and persists edits to all five TikTok intent lanes", async () => {
    const onRunChange = vi.fn();
    render(
      <ResearchPlanEditor
        run={makeTikTokRun()}
        onRunChange={onRunChange}
        onStart={vi.fn()}
        onCancel={vi.fn()}
        onRegeneratePlan={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Pain query")).toBeTruthy();
    expect(screen.getByLabelText("Desire query")).toBeTruthy();
    expect(screen.getByLabelText("Workaround query")).toBeTruthy();
    expect(screen.getByLabelText("Purchase intent query")).toBeTruthy();
    expect(screen.getByLabelText("Contradiction query")).toBeTruthy();
    expect(screen.getByText("TikTok actor charges capped at $5")).toBeTruthy();

    const painInput = screen.getByLabelText("Pain query");
    fireEvent.change(painInput, {
      target: { value: "budgeting app weekly review frustration" },
    });
    fireEvent.blur(painInput);

    await waitFor(() => expect(onRunChange).toHaveBeenCalledTimes(1));
    const updatedRun = onRunChange.mock.calls[0][0] as ResearchRun;
    expect(updatedRun.agents[0].tiktokQueryPlan?.queries[0].text).toBe(
      "budgeting app weekly review frustration",
    );
  });

  it("explains multi-pass collection while the TikTok agent runs", () => {
    const run = makeTikTokRun("running");
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json(run));

    render(
      <ResearchRunning
        runId={run.id}
        initialRun={run}
        onComplete={vi.fn()}
        onFailed={vi.fn()}
        onCancel={vi.fn()}
        onPollingError={vi.fn()}
      />,
    );

    expect(screen.getByText(/discovery → comments → creator baselines/i)).toBeTruthy();
    expect(screen.getByText(/maximum actor charges/i)).toBeTruthy();
  });

  it("labels TikTok-only output as attention evidence without product actions", () => {
    render(
      <ResearchSummary
        title="TikTok budgeting signals"
        insights={["Workarounds repeat"]}
        topProblems={[
          {
            problem: "Weekly reviews are tedious",
            intensity: 7,
            mentions: 4,
            evidence: "Repeated across creators",
          },
        ]}
        stats={{ totalSources: 8, agentCount: 1, totalTimeMs: 1200 }}
        tiktokAssessment={assessment}
        isTikTokOnly
        onProblemClick={vi.fn()}
        onViewFullReport={vi.fn()}
      />,
    );

    expect(screen.getByText("TikTok attention signal")).toBeTruthy();
    expect(screen.getByText("TikTok signal assessment")).toBeTruthy();
    expect(screen.getByText(/not a product GO\/NO-GO decision/i)).toBeTruthy();
    expect(screen.queryByText("Pursue → Solution phase")).toBeNull();
    expect(screen.queryByText("Explore this problem")).toBeNull();
    expect(screen.getByText(/landing-page intent test/i)).toBeTruthy();
  });

  it("keeps the global product verdict for mixed-source reports", () => {
    render(
      <ResearchSummary
        title="Mixed-source signals"
        insights={["Evidence repeats"]}
        topProblems={[
          {
            problem: "Weekly reviews are tedious",
            intensity: 7,
            mentions: 9,
            evidence: "Repeated across TikTok and Reddit",
          },
        ]}
        stats={{ totalSources: 18, agentCount: 2, totalTimeMs: 2200 }}
        tiktokAssessment={assessment}
        onProblemClick={vi.fn()}
        onViewFullReport={vi.fn()}
      />,
    );

    expect(screen.getByText("Research Verdict")).toBeTruthy();
    expect(screen.getByText("Pursue → Solution phase")).toBeTruthy();
    expect(screen.getByText("TikTok signal assessment")).toBeTruthy();
  });
});
