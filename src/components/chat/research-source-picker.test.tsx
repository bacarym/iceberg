import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResearchSourcePicker } from "./research-source-picker";
import type { DiscoveryState } from "@/types";

afterEach(cleanup);
describe("research source picker", () => {
  it("offers App Store and Meta Ads, excludes retired sources, and submits the actual choices", () => {
    const onConfirm = vi.fn();
    const discovery: DiscoveryState = { stage: "choosing_sources", brief: "Cinq apps en France", recommendedSources: [], selectedSources: [], allowWebFallback: false };
    render(<ResearchSourcePicker discovery={discovery} french onConfirm={onConfirm} />);
    expect(screen.queryByText("Hacker News")).toBeNull();
    expect(screen.queryByText("Product Hunt")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /App Store/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Meta Ads/i }));
    fireEvent.click(screen.getByRole("button", { name: "Préparer le plan de recherche" }));
    expect(onConfirm).toHaveBeenCalledWith(["app-store", "apify-meta-ads"], false);
  });

  it("does not submit retired selections from an old conversation", () => {
    const onConfirm = vi.fn();
    const discovery: DiscoveryState = { stage: "ready", brief: "Apps", recommendedSources: ["hn-algolia"], selectedSources: ["apify-producthunt"], allowWebFallback: false };
    render(<ResearchSourcePicker discovery={discovery} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "Prepare research plan" }));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
