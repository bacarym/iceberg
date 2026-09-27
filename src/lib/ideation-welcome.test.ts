import { describe, expect, it } from "vitest";
import type { Message } from "@/types";
import {
  isIdeationWelcomeText,
  shouldRejectIdeationWelcome,
  withoutStrayIdeationWelcomes,
  getInitialDiscoveryRequest,
} from "./ideation-welcome";

const welcome =
  "I'll help you discover an idea that shows enough potential to pursue further. In this phase, we'll either explore your existing idea or brainstorm new ones based on real problems people are experiencing.\n\nDo you already have an idea in mind, or would you like to explore ideas together?";

const userMessage: Message = {
  id: "user-1",
  role: "user",
  content: "Give me functional screens.",
  phase: "solution",
  timestamp: new Date("2026-08-23T22:00:00.000Z"),
};

const welcomeMessage: Message = {
  id: "welcome-1",
  role: "assistant",
  content: welcome,
  phase: "solution",
  timestamp: new Date("2026-08-23T22:01:00.000Z"),
};

describe("ideation welcome guards", () => {
  it("rejects the stock welcome outside ideation", () => {
    expect(
      shouldRejectIdeationWelcome(
        { currentPhase: "solution", messages: [userMessage] },
        "assistant",
        welcome,
      ),
    ).toBe(true);
  });

  it("rejects the stock welcome once any message exists", () => {
    expect(
      shouldRejectIdeationWelcome(
        { currentPhase: "ideation", messages: [userMessage] },
        "assistant",
        welcome,
      ),
    ).toBe(true);
  });

  it("allows the first welcome on an empty ideation project", () => {
    expect(
      shouldRejectIdeationWelcome(
        { currentPhase: "ideation", messages: [] },
        "assistant",
        welcome,
      ),
    ).toBe(false);
  });

  it("hides stray welcomes once the project has left Discover", () => {
    expect(
      withoutStrayIdeationWelcomes(
        [userMessage, welcomeMessage],
        "solution",
      ).map((message) => message.id),
    ).toEqual(["user-1"]);
  });

  it("keeps the welcome during Discover", () => {
    expect(
      withoutStrayIdeationWelcomes(
        [{ ...welcomeMessage, phase: "ideation" }],
        "ideation",
      ),
    ).toHaveLength(1);
    expect(isIdeationWelcomeText(welcome)).toBe(true);
  });

  it("uses the entered project topic for an empty conversation or a stock welcome", () => {
    const project = { name: "Trouve cinq idées d’apps simples aux US", currentPhase: "ideation" as const, messages: [] as Message[] };
    expect(getInitialDiscoveryRequest(project)).toBe(project.name);
    expect(getInitialDiscoveryRequest({ ...project, messages: [welcomeMessage] })).toBe(project.name);
    expect(getInitialDiscoveryRequest({ ...project, initialRequestSent: true })).toBeNull();
    expect(getInitialDiscoveryRequest({ ...project, messages: [userMessage] })).toBeNull();
    expect(getInitialDiscoveryRequest({ ...project, name: "Project abc12345" })).toBeNull();
    expect(getInitialDiscoveryRequest({ ...project, name: "Project new" })).toBeNull();
    expect(getInitialDiscoveryRequest({ ...project, name: "Project project-", isPlaceholder: true })).toBeNull();
    expect(getInitialDiscoveryRequest({ ...project, name: "Project new", isPlaceholder: false })).toBe("Project new");
  });

  it("hides the stock welcome once the initial request is in the Discover conversation", () => {
    expect(withoutStrayIdeationWelcomes([welcomeMessage, userMessage], "ideation")).toEqual([userMessage]);
  });

  it("preserves a user's message quoting the old welcome", () => {
    const quoted = { ...userMessage, content: `Why do you keep saying ${welcome}?` };
    expect(withoutStrayIdeationWelcomes([quoted], "ideation")).toEqual([quoted]);
  });
});
