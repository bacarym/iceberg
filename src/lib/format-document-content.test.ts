import { describe, expect, it } from "vitest";
import {
  documentPreviewText,
  parseDocumentText,
  productSpecToDocumentText,
  visibleDocumentText,
} from "./format-document-content";
import type { ProductSpec } from "@/types";

const PRODUCT_SPEC: ProductSpec = {
  strategy: {
    customer: "B2C: people after a friendship breakup.",
    problem: "They lack ongoing support.",
    businessModel: "SaaS subscription.",
    successMetric: "Subscription durability.",
  },
  userExperience: {
    trigger: "After ghosting or a confirmed breakup.",
    format: "iOS app.",
    tracking: "Answers stay on device.",
  },
  coreMechanics: {
    flow: "A long qualification onboarding.",
    logic: "Reciprocity is required before repair.",
    inputs: "Sudden ending, gradual distance.",
  },
  resultsAndTrust: {
    display: "Progress timeline.",
    trustElements: "Local storage.",
    alternatives: "Pause the path.",
    cta: "Continue.",
  },
  measurement: {
    keyMetrics: "Retention.",
    attribution: "In-app events.",
    roiProof: "Before and after notes.",
  },
};

describe("parseDocumentText", () => {
  it("renders a product spec JSON object as titled sections, not raw JSON", () => {
    const blocks = parseDocumentText(JSON.stringify(PRODUCT_SPEC, null, 2));
    const text = visibleDocumentText(blocks);

    expect(text).not.toContain("{");
    expect(text).not.toContain('"strategy"');
    expect(blocks.find((block) => block.type === "heading")?.text).toBe("Strategy");
    expect(
      blocks.filter((block) => block.type === "label").map((block) => block.text),
    ).toContain("Customer");
    expect(text).toContain("B2C: people after a friendship breakup.");
    expect(text).toContain("User experience");
  });

  it("renders research markdown without heading hashes or quote marks", () => {
    const blocks = parseDocumentText(
      `# Casual bettors\n\nSynthesized from 5 agents.\n\n## Key insights\n\n- Bankroll tools miss casual users\n\n### Late deposits (intensity 8/10, 21 mentions)\nThey wait too long to add money.\n> I always deposit after I already lost.\n`,
      { skipHeading: "Research Report" },
    );
    const text = visibleDocumentText(blocks);

    expect(text).not.toContain("#");
    expect(text).not.toContain(">");
    expect(blocks[0]).toEqual({ type: "heading", text: "Casual bettors" });
    expect(blocks.some((block) => block.type === "quote")).toBe(true);
    expect(text).toContain("I always deposit after I already lost.");
  });

  it("uses the first paragraph for card previews instead of markdown titles", () => {
    expect(
      documentPreviewText(
        `# Casual bettors\n\nSynthesized from 5 agents.\n`,
      ),
    ).toBe("Synthesized from 5 agents.");
    expect(
      documentPreviewText(JSON.stringify(PRODUCT_SPEC, null, 2)),
    ).toBe("B2C: people after a friendship breakup.");
  });
});

describe("productSpecToDocumentText", () => {
  it("writes a readable document that parses back without JSON", () => {
    const written = productSpecToDocumentText(PRODUCT_SPEC);
    expect(written).not.toContain("{");
    expect(written).toContain("## Strategy");

    const blocks = parseDocumentText(written);
    expect(visibleDocumentText(blocks)).toContain("SaaS subscription.");
    expect(visibleDocumentText(blocks)).not.toContain("##");
  });
});
