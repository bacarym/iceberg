import { describe, it, expect } from "vitest";
import {
  buildScopingPrompt,
  buildRefinePrompt,
  parseBacklogJSON,
  parseRefinedStoryJSON,
} from "./scoping-generator";
import type { BacklogStory, MvpFeature, ProductSpec } from "@/types";

const mockFeatures: MvpFeature[] = [
  { id: "f1", title: "Wallet picker", priority: "P0", description: "User picks brand" },
  { id: "f2", title: "Setup guide", priority: "P0", description: "Guided steps" },
];

const mockSpec: ProductSpec = {
  strategy: { customer: "B2C", problem: "P", businessModel: "Aff", successMetric: "M" },
  userExperience: { trigger: "T", format: "W", tracking: "I" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "A", roiProof: "R" },
};

function makeAcceptanceCriteria(count = 2) {
  return Array.from({ length: count }, (_, index) => ({
    given: `G${index}`,
    when: `W${index}`,
    then: `T${index}`,
  }));
}

const mockStory: BacklogStory = {
  id: "story_1",
  featureId: "f1",
  title: "As a user I want to pick a brand so that I can start setup",
  acceptanceCriteria: [
    { id: "ac_1", given: "I'm on picker", when: "I select brand", then: "setup starts" },
  ],
  priority: "P0",
  estimate: "S",
};

describe("scoping-generator", () => {
  describe("buildScopingPrompt", () => {
    it("includes features and product spec context", () => {
      const p = buildScopingPrompt({ projectName: "X", mvpFeatures: mockFeatures, productSpec: mockSpec });
      expect(p).toContain("Wallet picker");
      expect(p).toContain("Setup guide");
      expect(p).toContain("B2C");
    });

    it("requests a strict root object for provider compatibility", () => {
      const p = buildScopingPrompt({ projectName: "X", mvpFeatures: mockFeatures, productSpec: mockSpec });
      expect(p.toLowerCase()).toContain("strict json");
      expect(p).toContain('"stories"');
    });
  });

  describe("buildRefinePrompt", () => {
    it("regenerate-ac asks for fresh AC only", () => {
      const p = buildRefinePrompt(mockStory, "regenerate-ac", { productSpec: mockSpec });
      expect(p.toLowerCase()).toContain("regenerate");
      expect(p).toContain("As a user I want to pick");
    });

    it("split asks for 2 stories", () => {
      const p = buildRefinePrompt(mockStory, "split", { productSpec: mockSpec });
      expect(p).toContain("2 stories");
      expect(p).toContain('"stories"');
    });

    it("refine-title asks for better title", () => {
      const p = buildRefinePrompt(mockStory, "refine-title", { productSpec: mockSpec });
      expect(p.toLowerCase()).toContain("title");
    });
  });

  describe("parseBacklogJSON", () => {
    const validStory = (i: number) => ({
      featureId: `f${i}`,
      title: `As a user I want X${i} so that Y${i}`,
      acceptanceCriteria: makeAcceptanceCriteria(),
      priority: i % 2 === 0 ? "P0" : "P1",
    });
    const makeStoryArray = (n: number) =>
      JSON.stringify(Array.from({ length: n }, (_, i) => validStory(i)));

    const validArray = makeStoryArray(5);

    it("parses valid array, assigns IDs", () => {
      const rich = JSON.stringify([
        {
          featureId: "f1",
          title: "As a user I want X so that Y",
          description: "desc",
          acceptanceCriteria: makeAcceptanceCriteria(),
          priority: "P0",
          estimate: "M",
        },
        ...Array.from({ length: 4 }, (_, i) => validStory(i + 2)),
      ]);
      const bk = parseBacklogJSON(rich, "proj_1");
      expect(bk).not.toBeNull();
      expect(bk?.stories).toHaveLength(5);
      expect(bk?.stories[0].id).toMatch(/^story_/);
      expect(bk?.stories[0].acceptanceCriteria[0].id).toMatch(/^ac_/);
    });

    it("strips code fences", () => {
      const fenced = "```json\n" + validArray + "\n```";
      expect(parseBacklogJSON(fenced, "p")).not.toBeNull();
    });

    it("returns null on empty array", () => {
      expect(parseBacklogJSON("[]", "p")).toBeNull();
    });

    it("returns null on invalid JSON", () => {
      expect(parseBacklogJSON("not json", "p")).toBeNull();
    });

    it("rejects story without acceptanceCriteria", () => {
      const bad = JSON.stringify(
        Array.from({ length: 5 }, (_, i) =>
          i === 0 ? { title: "t", priority: "P0" } : validStory(i + 1),
        ),
      );
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("rejects story with invalid priority (e.g. P3)", () => {
      const bad = JSON.stringify(
        Array.from({ length: 5 }, (_, i) =>
          i === 0
            ? {
                title: "t",
                priority: "P3",
                acceptanceCriteria: makeAcceptanceCriteria(),
              }
            : validStory(i + 1),
        ),
      );
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("rejects AC missing a required field", () => {
      const bad = JSON.stringify(
        Array.from({ length: 5 }, (_, i) =>
          i === 0
            ? {
                title: "t",
                priority: "P0",
                acceptanceCriteria: [{ given: "only given" }],
              }
            : validStory(i + 1),
        ),
      );
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("rejects non-string title", () => {
      const bad = JSON.stringify(
        Array.from({ length: 5 }, (_, i) =>
          i === 0
            ? {
                title: 42,
                priority: "P0",
                acceptanceCriteria: makeAcceptanceCriteria(),
              }
            : validStory(i + 1),
        ),
      );
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("rejects a root-level object (must be array)", () => {
      const bad = JSON.stringify({ stories: [] });
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("tolerates missing optional fields", () => {
      const minimal = JSON.stringify(
        Array.from({ length: 5 }, () => ({
          title: "t",
          priority: "P0",
          acceptanceCriteria: makeAcceptanceCriteria(),
        })),
      );
      const bk = parseBacklogJSON(minimal, "p");
      expect(bk).not.toBeNull();
      expect(bk?.stories[0].description).toBeUndefined();
    });

    it("rejects fewer than 5 stories", () => {
      expect(parseBacklogJSON(makeStoryArray(4), "p")).toBeNull();
    });

    it("rejects more than 15 stories", () => {
      expect(parseBacklogJSON(makeStoryArray(16), "p")).toBeNull();
    });

    it.each([1, 5])(
      "rejects a story containing %s acceptance criteria",
      (count) => {
        const stories = Array.from({ length: 5 }, (_, index) => ({
          ...validStory(index),
          acceptanceCriteria:
            index === 0
              ? makeAcceptanceCriteria(count)
              : makeAcceptanceCriteria(),
        }));
        expect(
          parseBacklogJSON(JSON.stringify(stories), "p"),
        ).toBeNull();
      },
    );

    it("accepts exactly 5 stories (lower bound)", () => {
      const bk = parseBacklogJSON(makeStoryArray(5), "p");
      expect(bk).not.toBeNull();
      expect(bk?.stories).toHaveLength(5);
    });

    it("accepts exactly 15 stories (upper bound)", () => {
      const bk = parseBacklogJSON(makeStoryArray(15), "p");
      expect(bk).not.toBeNull();
      expect(bk?.stories).toHaveLength(15);
    });
  });

  describe("parseRefinedStoryJSON", () => {
    it("regenerate-ac returns story with new AC", () => {
      const raw = JSON.stringify({
        title: "same title",
        priority: "P0",
        acceptanceCriteria: [
          { given: "G1", when: "W1", then: "T1" },
          { given: "G2", when: "W2", then: "T2" },
        ],
      });
      const out = parseRefinedStoryJSON(raw, "regenerate-ac", mockStory);
      expect(out).toHaveLength(1);
      expect(out?.[0].acceptanceCriteria).toHaveLength(2);
      expect(out?.[0].id).toBe("story_1");
    });

    it("split returns 2 stories with new IDs", () => {
      const raw = JSON.stringify([
        { title: "Story A", priority: "P2", acceptanceCriteria: makeAcceptanceCriteria() },
        { title: "Story B", priority: "P2", acceptanceCriteria: makeAcceptanceCriteria() },
      ]);
      const out = parseRefinedStoryJSON(raw, "split", mockStory);
      expect(out).toHaveLength(2);
      expect(out?.[0].id).not.toBe("story_1");
      expect(out?.[0].featureId).toBe(mockStory.featureId);
      expect(out?.every((story) => story.priority === "P0")).toBe(true);
      expect(out?.every((story) => story.estimate === "S")).toBe(true);
    });

    it.each([1, 5])(
      "rejects regenerate-ac output containing %s criteria",
      (count) => {
        const raw = JSON.stringify({
          title: mockStory.title,
          priority: mockStory.priority,
          acceptanceCriteria: makeAcceptanceCriteria(count),
        });
        expect(
          parseRefinedStoryJSON(raw, "regenerate-ac", mockStory),
        ).toBeNull();
      },
    );

    it.each([1, 5])(
      "rejects split output when a child contains %s criteria",
      (count) => {
        const raw = JSON.stringify([
          {
            title: "Story A",
            priority: "P2",
            acceptanceCriteria: makeAcceptanceCriteria(count),
          },
          {
            title: "Story B",
            priority: "P2",
            acceptanceCriteria: makeAcceptanceCriteria(),
          },
        ]);
        expect(
          parseRefinedStoryJSON(raw, "split", mockStory),
        ).toBeNull();
      },
    );

    it("refine-title returns the same story with new title", () => {
      const raw = JSON.stringify({ title: "Better title" });
      const out = parseRefinedStoryJSON(raw, "refine-title", mockStory);
      expect(out?.[0].title).toBe("Better title");
      expect(out?.[0].acceptanceCriteria).toEqual(mockStory.acceptanceCriteria);
    });
  });
});
