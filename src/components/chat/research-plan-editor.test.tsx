import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ResearchRun } from "@/types";
import { ResearchPlanEditor } from "./research-plan-editor";

function makeRun(): ResearchRun {
  return {
    id: "run-1",
    projectId: "p1",
    topic: "ghosting",
    mode: "deep",
    status: "draft",
    estimatedCostUsd: 0.4,
    createdAt: "2026-08-25T12:00:00.000Z",
    agents: [
      {
        id: "ag-1",
        agentDefId: "reddit-complaints",
        name: "Reddit Complaints Hunter",
        emoji: "😤",
        sourceId: "apify-reddit",
        query: "ghosting",
        focus: "endings",
        themeId: "ghosting",
        themeTitle: "Ghosting and sudden endings",
        sourceParamsOverride: { maxItems: 40 },
        status: "pending",
        addedAt: "2026-08-25T12:00:00.000Z",
      },
      {
        id: "ag-2",
        agentDefId: "twitter-rants",
        name: "X/Twitter Rants",
        emoji: "🌋",
        sourceId: "apify-twitter",
        query: "ghosted",
        focus: "rants",
        themeId: "ghosting",
        themeTitle: "Ghosting and sudden endings",
        sourceParamsOverride: { maxItems: 80 },
        status: "pending",
        addedAt: "2026-08-25T12:00:00.000Z",
      },
    ],
  };
}

describe("<ResearchPlanEditor> themed board", () => {
  it("shows the planned queries and says collection has not started", () => {
    const onStart = vi.fn();
    const onRegeneratePlan = vi.fn();
    render(<ResearchPlanEditor run={makeRun()} french onRunChange={vi.fn()} onStart={onStart} onCancel={vi.fn()} onRegeneratePlan={onRegeneratePlan} />);
    expect(screen.getByText(/Aucune recherche n’a encore été lancée/)).toBeTruthy();
    fireEvent.click(screen.getByText("Voir les recherches prévues"));
    expect(screen.getByText("ghosted")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Repréparer le plan" }));
    expect(onRegeneratePlan).toHaveBeenCalledWith("deep");
    expect(onStart).not.toHaveBeenCalled();
  });

  it("groups sources under theme titles and launches the draft", () => {
    const onStart = vi.fn();
    const onCancel = vi.fn();
    render(
      <ResearchPlanEditor
        run={makeRun()}
        onRunChange={vi.fn()}
        onStart={onStart}
        onCancel={onCancel}
        onRegeneratePlan={vi.fn()}
      />,
    );

    expect(screen.getByText("Ghosting and sudden endings")).toBeTruthy();
    expect(screen.getAllByText("posts").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Launch" }));
    expect(onStart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard plan" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
