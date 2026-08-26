"use client";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PhaseNavigation } from "./phase-navigation";

const getResearchReport = vi.fn();

vi.mock("@/store/project-store", () => ({
  useProjectStore: () => ({ getResearchReport }),
}));

describe("<PhaseNavigation> compact", () => {
  it("opens contextual phase choices and changes to an available phase", () => {
    const onPhaseChange = vi.fn();
    getResearchReport.mockReturnValue({ id: "report-1" });

    render(
      <PhaseNavigation
        currentPhase="research"
        phases={{
          ideation: "completed",
          research: "current",
          solution: "current",
        }}
        onPhaseChange={onPhaseChange}
        variant="compact"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Current phase: Validate" }),
    );

    fireEvent.click(screen.getByRole("menuitem", { name: "Discover" }));

    expect(onPhaseChange).toHaveBeenCalledWith("ideation");
  });

  it("keeps Solution disabled when no research report exists", () => {
    const onPhaseChange = vi.fn();
    getResearchReport.mockReturnValue(undefined);

    render(
      <PhaseNavigation
        currentPhase="research"
        phases={{
          ideation: "completed",
          research: "current",
          solution: "current",
        }}
        onPhaseChange={onPhaseChange}
        variant="compact"
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Current phase: Validate" }),
    );

    expect(
      (
        screen.getByRole("menuitem", {
          name: "Solution (finish Validate first)",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
});
