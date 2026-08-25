import { describe, it, expect } from "vitest";
import {
  buildBriefPrompt,
  parseBriefJSON,
  serializeBriefToMarkdown,
} from "./brief-generator";
import type { Brief, ProductSpec, ResearchReport } from "@/types";

const mockSpec: ProductSpec = {
  strategy: {
    customer: "B2C — first-time crypto buyers",
    problem: "Hardware wallet setup is confusing",
    businessModel: "Affiliate",
    successMetric: "Activation rate > 60%",
  },
  userExperience: {
    trigger: "After user spends 2 min on comparison page",
    format: "Widget embed",
    tracking: "In-session only",
  },
  coreMechanics: {
    flow: "4-step guided setup",
    logic: "Branded recommendations based on answers",
    inputs: "Budget, use case, security level",
  },
  resultsAndTrust: {
    display: "Step-by-step visual setup",
    trustElements: "Security badges, reviews",
    alternatives: "Show both Ledger and Trezor side-by-side",
    cta: "Buy from official site",
  },
  measurement: {
    keyMetrics: "Setup completion rate",
    attribution: "UTM parameters",
    roiProof: "Comparison to baseline conversion",
  },
};

const mockReport: ResearchReport = {
  report: "# Mock report",
  title: "Ledger ecommerce pain points",
  agents: [],
  insights: ["Users are overwhelmed by setup", "Security confusion is top"],
  topProblems: [
    {
      problem: "Setup confusion",
      intensity: 8,
      mentions: 42,
      evidence: "40+ Reddit threads",
      quote: "I don't even know where to start",
    },
  ],
  stats: { totalSources: 50, totalTimeMs: 120000, agentCount: 4 },
  completedAt: new Date(),
};

describe("brief-generator", () => {
  describe("buildBriefPrompt", () => {
    it("includes productSpec sections", () => {
      const prompt = buildBriefPrompt({ projectName: "Ledger Helper", productSpec: mockSpec });
      expect(prompt).toContain("Hardware wallet setup is confusing");
      expect(prompt).toContain("4-step guided setup");
    });

    it("includes research quotes when provided", () => {
      const prompt = buildBriefPrompt({
        projectName: "Ledger Helper",
        productSpec: mockSpec,
        researchReport: mockReport,
      });
      expect(prompt).toContain("I don't even know where to start");
    });

    it("falls back gracefully when no researchReport (SC10 legacy path)", () => {
      const prompt = buildBriefPrompt({ projectName: "X", productSpec: mockSpec });
      expect(prompt).toContain("No research report available.");
      expect(prompt).toContain("Hardware wallet setup is confusing");
    });

    it("works without selectedProblem", () => {
      const prompt = buildBriefPrompt({
        projectName: "X",
        productSpec: mockSpec,
        researchReport: mockReport,
      });
      expect(prompt).toContain("No specific problem pre-selected");
    });

    it("requests strict JSON output", () => {
      const prompt = buildBriefPrompt({ projectName: "X", productSpec: mockSpec });
      expect(prompt.toLowerCase()).toContain("strict json");
    });
  });

  describe("parseBriefJSON", () => {
    const validJSON = JSON.stringify({
      executiveSummary: "A summary",
      personas: [{ name: "N", description: "D", painPoints: [], goals: [] }],
      problemEvidence: { problem: "P", intensity: 7, mentions: 20, sources: 5 },
      solutionOverview: "Overview",
      mvpFeatures: Array.from({ length: 4 }, (_, index) => ({
        id: `f${index}`,
        title: `Feature ${index}`,
        priority: index < 3 ? "P0" : "P1",
        description: `Description ${index}`,
      })),
      userFlows: [{ name: "Flow", steps: ["s1"] }],
      techStack: {
        frontend: "Next",
        backend: "Next",
        database: "Pg",
        hosting: "V",
        thirdPartyApis: [],
        reasoning: "R",
      },
    });

    it("parses a valid response", () => {
      const result = parseBriefJSON(validJSON, "proj_1");
      expect(result).not.toBeNull();
      expect(result?.projectId).toBe("proj_1");
      expect(result?.personas).toHaveLength(1);
    });

    it("strips markdown code fences before parsing", () => {
      const fenced = "```json\n" + validJSON + "\n```";
      expect(parseBriefJSON(fenced, "proj_1")).not.toBeNull();
    });

    it("returns null on invalid JSON", () => {
      expect(parseBriefJSON("not json", "p")).toBeNull();
    });

    it("returns null when a required field is missing", () => {
      const missingPersonas = JSON.stringify({
        ...JSON.parse(validJSON),
        personas: undefined,
      });
      expect(parseBriefJSON(missingPersonas, "p")).toBeNull();
    });

    it.each([3, 9])(
      "returns null when MVP feature count is %s",
      (count) => {
        const parsed = JSON.parse(validJSON) as {
          mvpFeatures: unknown[];
        };
        parsed.mvpFeatures = parsed.mvpFeatures.slice(0, count);
        while (parsed.mvpFeatures.length < count) {
          parsed.mvpFeatures.push({
            id: `extra-${parsed.mvpFeatures.length}`,
            title: "Extra",
            priority: "P2",
            description: "Extra feature",
          });
        }

        expect(
          parseBriefJSON(JSON.stringify(parsed), "p"),
        ).toBeNull();
      },
    );

    it("assigns id and generatedAt", () => {
      const result = parseBriefJSON(validJSON, "proj_1");
      expect(result?.id).toMatch(/^brief_/);
      expect(result?.generatedAt).toBeTruthy();
    });
  });

  describe("serializeBriefToMarkdown", () => {
    it("renders all 7 sections with headings", () => {
      const brief: Brief = {
        id: "brief_1",
        projectId: "proj_1",
        generatedAt: "2026-04-24T10:00:00.000Z",
        executiveSummary: "Pitch.",
        personas: [
          { name: "Nina", description: "Newbie", quote: "help", painPoints: ["confused"], goals: ["safe"] },
        ],
        problemEvidence: { problem: "Setup", intensity: 8, mentions: 42, quote: "help", sources: 7 },
        solutionOverview: "A guided widget.",
        mvpFeatures: [
          { id: "f1", title: "Picker", priority: "P0", description: "d" },
          { id: "f2", title: "Guide", priority: "P1", description: "d" },
        ],
        userFlows: [{ name: "Setup", steps: ["one", "two"] }],
        techStack: {
          frontend: "Next",
          backend: "Node",
          database: "Pg",
          hosting: "V",
          thirdPartyApis: ["Stripe"],
          reasoning: "Lean",
        },
        markdown: "",
      };
      const md = serializeBriefToMarkdown(brief, "Ledger Helper");
      expect(md).toContain("# Ledger Helper — Build Brief");
      expect(md).toContain("## Executive Summary");
      expect(md).toContain("## Personas");
      expect(md).toContain("## Problem Evidence");
      expect(md).toContain("## Solution Overview");
      expect(md).toContain("## MVP Features");
      expect(md).toContain("## User Flows");
      expect(md).toContain("## Tech Stack");
      expect(md).toContain("P0");
      expect(md).toContain("Stripe");
    });
  });
});
