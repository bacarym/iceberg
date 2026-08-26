import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  ProjectModelSelector,
  ResearchModelBadge,
} from "./research-model-selector";

describe("<ProjectModelSelector>", () => {
  it("renders the global catalog as accessible model cards", () => {
    const onChange = vi.fn();
    render(
      <ProjectModelSelector
        value="gpt-5.6-luna"
        onChange={onChange}
      />,
    );

    const recommended = screen.getByRole("radio", {
      name: "GPT-5.6 Luna Max",
    });
    expect((recommended as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByRole("radio")).toHaveLength(7);
    expect(screen.getByText("Recommended")).toBeDefined();

    fireEvent.click(
      screen.getByRole("radio", { name: "Gemini 3.6 Flash" }),
    );
    expect(onChange).toHaveBeenCalledWith("gemini-3.6-flash");
    expect(screen.getAllByText("Higher latency").length).toBeGreaterThan(0);
    expect(screen.getByRole("radio", { name: "GPT-5.6 Terra Max" })).toBeDefined();
    expect(screen.getByRole("radio", { name: "GPT-5.6 Luna Ultra" })).toBeDefined();
    expect(screen.getByRole("radio", { name: "OpenAI" })).toBeDefined();
    expect(screen.getByRole("radio", { name: "Gemini 3.7 Flash" })).toBeDefined();
  });

  it("resolves legacy runs to the Luna model badge", () => {
    render(<ResearchModelBadge />);
    expect(screen.getByText("GPT-5.6 Luna Max")).toBeDefined();
  });
});
