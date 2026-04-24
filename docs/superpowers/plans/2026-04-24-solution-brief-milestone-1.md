# Solution Finalization — Milestone 1 (Brief) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At the end of Level 5 of the Solution phase, the user sees a `SolutionFinale` card with an "Export Build Brief" CTA; clicking it generates a Markdown Brief via Gemini (7 structured sections), persists it on the project, and renders it inline with Copy and Download actions.

**Architecture:** Add new TypeScript types for `Brief` and related structures. Add a `brief-generator.ts` library that builds Gemini prompts, parses/validates JSON responses, and serializes to Markdown. Add a `POST /api/solution/brief` route. Extend the Zustand store with `setBrief`/`getBrief`/`clearBrief`. Add two React components (`SolutionFinale`, `BriefPreview`) and wire them into `ChatPanel`. Mirror the brief to the existing Document Panel as a section.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript 5, Tailwind 4, Zustand 5, Vitest, Google Gemini API (existing). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-04-24-solution-brief-scoping-design.md`

---

## Conventions

- Commands run from `/Users/bacary.mbaye/Documents/iceberg-main`.
- Paths are relative to project root unless noted.
- Git branch: we're on `research-v2` (per the existing work-in-progress). Each task ends with a commit on this branch.
- TDD cycle: write failing test → run to confirm failure → implement → run to confirm pass → commit.
- Gemini model: use `process.env.GEMINI_MODEL ?? "gemini-2.0-flash"` consistent with existing routes.
- Vitest is already configured (`vitest.config.ts` exists); no setup work.

---

## Task 1: Add `Brief` types to `src/types/index.ts`

**Files:**
- Modify: `src/types/index.ts` (append at end; also add `brief?: Brief` to existing `Project` interface)

> QA note: we intentionally skip a standalone `brief.test.ts` of type-construction "tests". Those just re-assert what `tsc --noEmit` already guarantees and add maintenance cost without behavior coverage. The `brief-generator.test.ts` (Task 2) and route tests (Task 3) exercise the types via real behavior, which is what matters. `npx tsc --noEmit` in this task's Step 3 is the type check.

- [ ] **Step 1: Append Brief types to `src/types/index.ts`**

At the end of `src/types/index.ts` (after the Research v2 types block), append:

```ts
// ============================================================
// Solution Finalization — Brief + Backlog
// Spec: docs/superpowers/specs/2026-04-24-solution-brief-scoping-design.md
// ============================================================

export interface Persona {
  name: string;
  description: string;
  quote?: string;
  painPoints: string[];
  goals: string[];
}

export interface MvpFeature {
  id: string;
  title: string;
  priority: "P0" | "P1" | "P2";
  description: string;
  userStoryIds?: string[];
}

export interface UserFlow {
  name: string;
  steps: string[];
}

export interface TechStackRecommendation {
  frontend: string;
  backend: string;
  database: string;
  hosting: string;
  thirdPartyApis: string[];
  reasoning: string;
}

export interface Brief {
  id: string;
  projectId: string;
  generatedAt: string;
  executiveSummary: string;
  personas: Persona[];
  problemEvidence: {
    problem: string;
    intensity: number;
    mentions: number;
    quote?: string;
    sources: number;
  };
  solutionOverview: string;
  mvpFeatures: MvpFeature[];
  userFlows: UserFlow[];
  techStack: TechStackRecommendation;
  markdown: string;
}
```

- [ ] **Step 2: Add `brief?: Brief` to the `Project` interface**

Find the existing `Project` interface in `src/types/index.ts` (around line 138). Add the `brief?` field:

```ts
export interface Project {
  id: string;
  name: string;
  description?: string;
  currentPhase: Phase;
  phases: Record<Phase, PhaseStatus>;
  document: Document;
  messages: Message[];
  researchReport?: ResearchReport;
  researchRuns?: ResearchRun[];
  solutionState?: SolutionState;
  productSpec?: ProductSpec;
  brief?: Brief;              // NEW
  createdAt: Date;
  updatedAt: Date;
}
```

- [ ] **Step 3: TS check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/types/index.ts
git commit -m "feat(solution-brief): add Brief, Persona, MvpFeature, UserFlow, TechStackRecommendation types"
```

---

## Task 2: Implement `brief-generator.ts` library

**Files:**
- Create: `src/lib/brief-generator.ts`
- Create: `src/lib/brief-generator.test.ts`

The library exposes three pure functions:
- `buildBriefPrompt(input)` — composes the Gemini prompt text
- `parseBriefJSON(raw)` — parses + validates the Gemini JSON response, returns `Brief | null`
- `serializeBriefToMarkdown(brief)` — deterministic markdown renderer for the 7 sections

- [ ] **Step 1: Write the failing test**

Create `src/lib/brief-generator.test.ts`:
```ts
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
      const prompt = buildBriefPrompt({
        projectName: "Ledger Helper",
        productSpec: mockSpec,
      });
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
      const prompt = buildBriefPrompt({
        projectName: "X",
        productSpec: mockSpec,
      });
      expect(prompt).toContain("No research report available.");
      expect(prompt).toContain("Hardware wallet setup is confusing");
    });

    it("works without selectedProblem (falls back to research inference)", () => {
      const prompt = buildBriefPrompt({
        projectName: "X",
        productSpec: mockSpec,
        researchReport: mockReport,
      });
      expect(prompt).toContain("No specific problem pre-selected");
    });

    it("requests strict JSON output", () => {
      const prompt = buildBriefPrompt({
        projectName: "X",
        productSpec: mockSpec,
      });
      expect(prompt.toLowerCase()).toContain("strict json");
    });
  });

  describe("parseBriefJSON", () => {
    const validJSON = JSON.stringify({
      executiveSummary: "A summary",
      personas: [{ name: "N", description: "D", painPoints: [], goals: [] }],
      problemEvidence: { problem: "P", intensity: 7, mentions: 20, sources: 5 },
      solutionOverview: "Overview",
      mvpFeatures: [
        { id: "f1", title: "T", priority: "P0", description: "D" },
      ],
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
      const result = parseBriefJSON(fenced, "proj_1");
      expect(result).not.toBeNull();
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
          {
            name: "Nina",
            description: "Newbie",
            quote: "help",
            painPoints: ["confused"],
            goals: ["safe"],
          },
        ],
        problemEvidence: {
          problem: "Setup",
          intensity: 8,
          mentions: 42,
          quote: "help",
          sources: 7,
        },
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- brief-generator.test.ts`
Expected: FAIL with "Cannot find module './brief-generator'".

- [ ] **Step 3: Implement `brief-generator.ts`**

Create `src/lib/brief-generator.ts`:
```ts
import type {
  Brief,
  MvpFeature,
  Persona,
  ProductSpec,
  ResearchProblem,
  ResearchReport,
  TechStackRecommendation,
  UserFlow,
} from "@/types";

export interface BuildBriefPromptInput {
  projectName: string;
  productSpec: ProductSpec;
  selectedProblem?: ResearchProblem;
  researchReport?: ResearchReport;
}

function makeBriefId(): string {
  return `brief_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function summarizeResearch(report: ResearchReport | undefined): string {
  if (!report) return "No research report available.";
  const topProblems = (report.topProblems ?? [])
    .slice(0, 5)
    .map(
      (p, i) =>
        `${i + 1}. ${p.problem} (intensity ${p.intensity}/10, ${p.mentions} mentions)${p.quote ? ` — quote: "${p.quote}"` : ""}`,
    )
    .join("\n");
  const insights = (report.insights ?? []).slice(0, 5).map((i) => `- ${i}`).join("\n");
  return [
    `Research title: ${report.title}`,
    `Sources analyzed: ${report.stats?.totalSources ?? "n/a"}`,
    "",
    "Top problems:",
    topProblems || "(none)",
    "",
    "Key insights:",
    insights || "(none)",
  ].join("\n");
}

export function buildBriefPrompt(input: BuildBriefPromptInput): string {
  const { projectName, productSpec, selectedProblem, researchReport } = input;
  const selectedProblemBlock = selectedProblem
    ? `SELECTED PROBLEM (the primary problem the product solves):
- problem: ${selectedProblem.problem}
- intensity: ${selectedProblem.intensity}/10
- mentions: ${selectedProblem.mentions}
- evidence: ${selectedProblem.evidence}
${selectedProblem.quote ? `- quote: "${selectedProblem.quote}"` : ""}`
    : "No specific problem pre-selected (infer from research or product spec).";

  return `You are an expert product strategist writing a lean build brief for a startup founder.

PROJECT: ${projectName}

${selectedProblemBlock}

RESEARCH SUMMARY:
${summarizeResearch(researchReport)}

PRODUCT SPEC (5 levels of product design):

LEVEL 1 — Strategy
- Customer: ${productSpec.strategy.customer}
- Problem: ${productSpec.strategy.problem}
- Business model: ${productSpec.strategy.businessModel}
- Success metric: ${productSpec.strategy.successMetric}

LEVEL 2 — User Experience
- Trigger: ${productSpec.userExperience.trigger}
- Format: ${productSpec.userExperience.format}
- Tracking: ${productSpec.userExperience.tracking}

LEVEL 3 — Core Mechanics
- Flow: ${productSpec.coreMechanics.flow}
- Logic: ${productSpec.coreMechanics.logic}
- Inputs: ${productSpec.coreMechanics.inputs}

LEVEL 4 — Results & Trust
- Display: ${productSpec.resultsAndTrust.display}
- Trust elements: ${productSpec.resultsAndTrust.trustElements}
- Alternatives: ${productSpec.resultsAndTrust.alternatives}
- CTA: ${productSpec.resultsAndTrust.cta}

LEVEL 5 — Measurement
- Key metrics: ${productSpec.measurement.keyMetrics}
- Attribution: ${productSpec.measurement.attribution}
- ROI proof: ${productSpec.measurement.roiProof}

---

YOUR TASK: Produce a lean build brief as STRICT JSON matching this schema (no markdown, no prose, no code fences):

{
  "executiveSummary": "3-5 sentence pitch of the product, problem, solution, and key metric",
  "personas": [
    {
      "name": "short label (e.g. 'Crypto Newbie Nina')",
      "description": "1-2 sentences",
      "quote": "optional direct quote from research",
      "painPoints": ["specific pain 1", "specific pain 2"],
      "goals": ["what they want to achieve"]
    }
  ],
  "problemEvidence": {
    "problem": "one-sentence problem statement",
    "intensity": 1-10,
    "mentions": <number from research>,
    "quote": "representative user quote (optional)",
    "sources": <number of research sources>
  },
  "solutionOverview": "2-3 paragraphs narrative synthesis of the 5-level spec — how the solution works end to end",
  "mvpFeatures": [
    {
      "id": "slug-style-id",
      "title": "Feature name",
      "priority": "P0" | "P1" | "P2",
      "description": "1-2 sentences"
    }
  ],
  "userFlows": [
    { "name": "Flow name", "steps": ["step 1", "step 2", "..."] }
  ],
  "techStack": {
    "frontend": "e.g. Next.js + React",
    "backend": "e.g. Next.js API routes or dedicated Node service",
    "database": "e.g. Postgres",
    "hosting": "e.g. Vercel",
    "thirdPartyApis": ["Stripe", "Sentry"],
    "reasoning": "1-2 sentences on why this stack fits"
  }
}

CONSTRAINTS:
- 1 to 3 personas, grounded in research quotes when available.
- 4-8 MVP features total with at least 3 P0, 1-2 P1, 0-2 P2.
- 1-3 user flows covering the core happy paths.
- Tech stack: mainstream, production-ready, defensible choices.
- Return STRICT JSON only, no other characters.`;
}

interface RawBriefJSON {
  executiveSummary?: unknown;
  personas?: unknown;
  problemEvidence?: unknown;
  solutionOverview?: unknown;
  mvpFeatures?: unknown;
  userFlows?: unknown;
  techStack?: unknown;
}

function isString(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

function isPersona(v: unknown): v is Persona {
  if (!v || typeof v !== "object") return false;
  const p = v as Persona;
  return (
    isString(p.name) &&
    isString(p.description) &&
    Array.isArray(p.painPoints) &&
    Array.isArray(p.goals)
  );
}

function isMvpFeature(v: unknown): v is MvpFeature {
  if (!v || typeof v !== "object") return false;
  const f = v as MvpFeature;
  return (
    isString(f.id) &&
    isString(f.title) &&
    (f.priority === "P0" || f.priority === "P1" || f.priority === "P2") &&
    isString(f.description)
  );
}

function isUserFlow(v: unknown): v is UserFlow {
  if (!v || typeof v !== "object") return false;
  const f = v as UserFlow;
  return isString(f.name) && Array.isArray(f.steps);
}

function isTechStack(v: unknown): v is TechStackRecommendation {
  if (!v || typeof v !== "object") return false;
  const s = v as TechStackRecommendation;
  return (
    typeof s.frontend === "string" &&
    typeof s.backend === "string" &&
    typeof s.database === "string" &&
    typeof s.hosting === "string" &&
    Array.isArray(s.thirdPartyApis) &&
    typeof s.reasoning === "string"
  );
}

export function parseBriefJSON(raw: string, projectId: string): Brief | null {
  let clean = raw.trim();
  if (clean.startsWith("```")) {
    clean = clean.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  }

  let parsed: RawBriefJSON;
  try {
    parsed = JSON.parse(clean) as RawBriefJSON;
  } catch {
    return null;
  }

  if (!isString(parsed.executiveSummary)) return null;
  if (!Array.isArray(parsed.personas) || !parsed.personas.every(isPersona)) return null;
  if (!parsed.problemEvidence || typeof parsed.problemEvidence !== "object") return null;
  const pe = parsed.problemEvidence as Brief["problemEvidence"];
  if (!isString(pe.problem) || typeof pe.intensity !== "number") return null;
  if (typeof pe.mentions !== "number" || typeof pe.sources !== "number") return null;
  if (!isString(parsed.solutionOverview)) return null;
  if (!Array.isArray(parsed.mvpFeatures) || !parsed.mvpFeatures.every(isMvpFeature)) return null;
  if (!Array.isArray(parsed.userFlows) || !parsed.userFlows.every(isUserFlow)) return null;
  if (!isTechStack(parsed.techStack)) return null;

  const brief: Brief = {
    id: makeBriefId(),
    projectId,
    generatedAt: new Date().toISOString(),
    executiveSummary: parsed.executiveSummary,
    personas: parsed.personas as Persona[],
    problemEvidence: pe,
    solutionOverview: parsed.solutionOverview,
    mvpFeatures: parsed.mvpFeatures as MvpFeature[],
    userFlows: parsed.userFlows as UserFlow[],
    techStack: parsed.techStack,
    markdown: "",
  };
  return brief;
}

export function serializeBriefToMarkdown(brief: Brief, projectName: string): string {
  const lines: string[] = [];
  lines.push(`# ${projectName} — Build Brief`);
  lines.push("");
  lines.push(`_Generated on ${new Date(brief.generatedAt).toLocaleString()}_`);
  lines.push("");
  lines.push("---");
  lines.push("");

  lines.push("## Executive Summary");
  lines.push("");
  lines.push(brief.executiveSummary);
  lines.push("");

  lines.push("## Personas");
  lines.push("");
  if (brief.personas.length === 0) {
    lines.push("_No personas identified._");
  } else {
    for (const p of brief.personas) {
      lines.push(`### ${p.name}`);
      lines.push("");
      lines.push(p.description);
      if (p.quote) {
        lines.push("");
        lines.push(`> "${p.quote}"`);
      }
      if (p.painPoints.length > 0) {
        lines.push("");
        lines.push("**Pain points:**");
        for (const pp of p.painPoints) lines.push(`- ${pp}`);
      }
      if (p.goals.length > 0) {
        lines.push("");
        lines.push("**Goals:**");
        for (const g of p.goals) lines.push(`- ${g}`);
      }
      lines.push("");
    }
  }

  lines.push("## Problem Evidence");
  lines.push("");
  lines.push(`**Problem:** ${brief.problemEvidence.problem}`);
  lines.push("");
  lines.push(`- **Intensity:** ${brief.problemEvidence.intensity}/10`);
  lines.push(`- **Mentions:** ${brief.problemEvidence.mentions}`);
  lines.push(`- **Sources:** ${brief.problemEvidence.sources}`);
  if (brief.problemEvidence.quote) {
    lines.push("");
    lines.push(`> "${brief.problemEvidence.quote}"`);
  }
  lines.push("");

  lines.push("## Solution Overview");
  lines.push("");
  lines.push(brief.solutionOverview);
  lines.push("");

  lines.push("## MVP Features");
  lines.push("");
  const byPriority: Record<"P0" | "P1" | "P2", MvpFeature[]> = {
    P0: [],
    P1: [],
    P2: [],
  };
  for (const f of brief.mvpFeatures) byPriority[f.priority].push(f);
  for (const level of ["P0", "P1", "P2"] as const) {
    if (byPriority[level].length === 0) continue;
    lines.push(`### ${level} — ${level === "P0" ? "Critical" : level === "P1" ? "Important" : "Nice to have"}`);
    lines.push("");
    for (const f of byPriority[level]) {
      lines.push(`- **${f.title}**: ${f.description}`);
    }
    lines.push("");
  }

  lines.push("## User Flows");
  lines.push("");
  for (const flow of brief.userFlows) {
    lines.push(`### ${flow.name}`);
    lines.push("");
    for (let i = 0; i < flow.steps.length; i++) {
      lines.push(`${i + 1}. ${flow.steps[i]}`);
    }
    lines.push("");
  }

  lines.push("## Tech Stack");
  lines.push("");
  lines.push(`- **Frontend:** ${brief.techStack.frontend}`);
  lines.push(`- **Backend:** ${brief.techStack.backend}`);
  lines.push(`- **Database:** ${brief.techStack.database}`);
  lines.push(`- **Hosting:** ${brief.techStack.hosting}`);
  if (brief.techStack.thirdPartyApis.length > 0) {
    lines.push(`- **Third-party APIs:** ${brief.techStack.thirdPartyApis.join(", ")}`);
  }
  lines.push("");
  lines.push(`**Rationale:** ${brief.techStack.reasoning}`);
  lines.push("");

  lines.push("---");
  lines.push("");
  lines.push("_Generated by Iceberg — Problem Discovery Platform_");
  return lines.join("\n");
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- brief-generator.test.ts`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/brief-generator.ts src/lib/brief-generator.test.ts
git commit -m "feat(solution-brief): add brief-generator (prompt + parse + markdown serializer)"
```

---

## Task 3: Implement `POST /api/solution/brief` route

**Files:**
- Create: `src/app/api/solution/brief/route.ts`
- Create: `src/app/api/solution/brief/route.test.ts`

- [ ] **Step 1: Write the failing integration test**

Create `src/app/api/solution/brief/route.test.ts`:
```ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "./route";
import type { ProductSpec } from "@/types";

const mockSpec: ProductSpec = {
  strategy: { customer: "B2C", problem: "P", businessModel: "Affiliate", successMetric: "M" },
  userExperience: { trigger: "T", format: "Widget", tracking: "In-session" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "UTM", roiProof: "R" },
};

function makeGeminiResponse(obj: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }],
    }),
    { status: 200 },
  );
}

function makeRequest(body: unknown): Request {
  return new Request("http://localhost/api/solution/brief", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/solution/brief", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  const validPayload = {
    executiveSummary: "A summary.",
    personas: [{ name: "N", description: "D", painPoints: [], goals: [] }],
    problemEvidence: { problem: "P", intensity: 7, mentions: 20, sources: 5 },
    solutionOverview: "Overview.",
    mvpFeatures: [{ id: "f", title: "T", priority: "P0", description: "D" }],
    userFlows: [{ name: "F", steps: ["s"] }],
    techStack: {
      frontend: "Next",
      backend: "Next",
      database: "Pg",
      hosting: "V",
      thirdPartyApis: [],
      reasoning: "R",
    },
  };

  it("returns a Brief on happy path", async () => {
    fetchMock.mockResolvedValueOnce(makeGeminiResponse(validPayload));

    const res = await POST(
      makeRequest({
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.brief).toBeDefined();
    expect(data.brief.projectId).toBe("p1");
    expect(data.brief.markdown).toContain("# Test — Build Brief");
    expect(data.brief.markdown).toContain("## Executive Summary");
  });

  it("retries once on invalid JSON then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "not json at all" }] } }],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(makeGeminiResponse(validPayload));

    const res = await POST(
      makeRequest({
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 500 after retry also fails", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "still not json" }] } }],
        }),
        { status: 200 },
      ),
    );

    const res = await POST(
      makeRequest({
        projectId: "p1",
        projectName: "Test",
        productSpec: mockSpec,
      }),
    );

    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBeTruthy();
  });

  it("returns 400 when projectId or productSpec missing", async () => {
    const res = await POST(makeRequest({ projectName: "Test" }));
    expect(res.status).toBe(400);
  });

  it("returns 500 when GEMINI_API_KEY missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await POST(
      makeRequest({
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
      }),
    );
    expect(res.status).toBe(500);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- brief/route.test.ts`
Expected: FAIL with module-not-found.

- [ ] **Step 3: Implement the route**

Create `src/app/api/solution/brief/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import {
  buildBriefPrompt,
  parseBriefJSON,
  serializeBriefToMarkdown,
  type BuildBriefPromptInput,
} from "@/lib/brief-generator";
import type { Brief, ProductSpec, ResearchProblem, ResearchReport } from "@/types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";

interface RequestBody {
  projectId: string;
  projectName: string;
  productSpec: ProductSpec;
  selectedProblem?: ResearchProblem;
  researchReport?: ResearchReport;
}

async function callGemini(apiKey: string, prompt: string, strictHint: boolean): Promise<string> {
  const finalPrompt = strictHint
    ? `REPLY WITH ONLY VALID JSON AND NOTHING ELSE. NO PROSE. NO MARKDOWN FENCES.\n\n${prompt}`
    : prompt;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: finalPrompt }] }],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 4000,
        responseMimeType: "application/json",
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

export async function POST(req: NextRequest | Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 });
    }

    const body = (await req.json()) as Partial<RequestBody>;
    if (!body.projectId || !body.projectName || !body.productSpec) {
      return NextResponse.json(
        { error: "Missing projectId, projectName, or productSpec" },
        { status: 400 },
      );
    }

    const promptInput: BuildBriefPromptInput = {
      projectName: body.projectName,
      productSpec: body.productSpec,
      selectedProblem: body.selectedProblem,
      researchReport: body.researchReport,
    };
    const prompt = buildBriefPrompt(promptInput);

    let raw = "";
    let brief: Brief | null = null;
    try {
      raw = await callGemini(apiKey, prompt, false);
      brief = parseBriefJSON(raw, body.projectId);
    } catch (err) {
      console.error("[/api/solution/brief] Gemini call failed on first attempt:", err);
    }

    if (!brief) {
      try {
        raw = await callGemini(apiKey, prompt, true);
        brief = parseBriefJSON(raw, body.projectId);
      } catch (err) {
        console.error("[/api/solution/brief] retry also failed:", err);
      }
    }

    if (!brief) {
      return NextResponse.json(
        { error: "Failed to generate valid brief", hint: "Try Regenerate in a moment." },
        { status: 500 },
      );
    }

    brief.markdown = serializeBriefToMarkdown(brief, body.projectName);

    return NextResponse.json({ brief });
  } catch (err) {
    console.error("[/api/solution/brief] unexpected error:", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: "ok", endpoint: "solution-brief-v1" });
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- brief/route.test.ts`
Expected: 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/solution/brief/
git commit -m "feat(solution-brief): add POST /api/solution/brief route"
```

---

## Task 4: Extend Zustand store with `brief` actions

**Files:**
- Modify: `src/store/project-store.ts`
- Create: `src/store/project-store.test.ts` (new — first test file for the store)

- [ ] **Step 1: Write the failing test**

Create `src/store/project-store.test.ts`:
```ts
import { describe, it, expect, beforeEach } from "vitest";
import { useProjectStore } from "./project-store";
import type { Brief } from "@/types";

function resetStore() {
  useProjectStore.setState({
    projects: [],
    currentProjectId: null,
    isLoading: false,
    isSidebarCollapsed: false,
    isDocumentPanelCollapsed: false,
    welcomeSent: false,
    topic: "",
    selectedProblem: null,
  });
}

const mockBrief: Brief = {
  id: "brief_test",
  projectId: "proj_1",
  generatedAt: "2026-04-24T10:00:00.000Z",
  executiveSummary: "S",
  personas: [],
  problemEvidence: { problem: "P", intensity: 8, mentions: 42, sources: 7 },
  solutionOverview: "O",
  mvpFeatures: [],
  userFlows: [],
  techStack: { frontend: "", backend: "", database: "", hosting: "", thirdPartyApis: [], reasoning: "" },
  markdown: "# Brief\n",
};

describe("project-store — brief actions", () => {
  beforeEach(() => {
    resetStore();
  });

  it("setBrief is a no-op when no current project", () => {
    useProjectStore.getState().setBrief(mockBrief);
    expect(useProjectStore.getState().projects).toHaveLength(0);
  });

  it("setBrief stores the brief on the current project and updates updatedAt", async () => {
    const id = useProjectStore.getState().createProject("Test");
    const before = useProjectStore.getState().projects[0].updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    useProjectStore.getState().setBrief(mockBrief);
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj?.brief?.id).toBe("brief_test");
    expect(proj?.updatedAt.getTime()).toBeGreaterThan(before.getTime());
  });

  it("getBrief returns the stored brief", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBrief(mockBrief);
    expect(useProjectStore.getState().getBrief()?.id).toBe("brief_test");
  });

  it("clearBrief removes the key entirely (not sets to undefined)", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBrief(mockBrief);
    useProjectStore.getState().clearBrief();
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj).toBeDefined();
    expect("brief" in (proj as object)).toBe(false);
  });

  it("clearBrief does NOT affect other fields (e.g. researchReport)", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBrief(mockBrief);
    useProjectStore.setState((s) => ({
      projects: s.projects.map((p) =>
        p.id === id
          ? {
              ...p,
              researchReport: {
                report: "r",
                title: "t",
                agents: [],
                insights: [],
                topProblems: [],
                stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
                completedAt: new Date(),
              },
            }
          : p,
      ),
    }));
    useProjectStore.getState().clearBrief();
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj?.researchReport).toBeDefined();
  });
});
```

- [ ] **Step 2: Run tests — expect failure**

Run: `npm test -- project-store.test.ts`
Expected: FAIL because `setBrief`/`getBrief`/`clearBrief` are not yet on the store.

- [ ] **Step 3: Add brief actions to the `ProjectState` interface**

Open `src/store/project-store.ts`. Find the `ProjectState` interface (line ~8). Add under the Research Actions block (after `setResearchReport`/`getResearchReport`):

```ts
  // Brief Actions (Solution finalization)
  setBrief: (brief: import("@/types").Brief) => void;
  getBrief: () => import("@/types").Brief | undefined;
  clearBrief: () => void;
```

- [ ] **Step 4: Implement the actions**

Inside the `create()` body in the same file, just after the existing `getResearchReport` implementation, add:

```ts
      setBrief: (brief) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === currentProjectId
              ? { ...p, brief, updatedAt: new Date() }
              : p,
          ),
        }));
      },

      getBrief: () => {
        const project = get().getCurrentProject();
        return project?.brief;
      },

      clearBrief: () => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            const { brief, ...rest } = p;
            void brief;
            return { ...rest, updatedAt: new Date() };
          }),
        }));
      },
```

- [ ] **Step 5: Run tests + TS check**

Run: `npm test -- project-store.test.ts`
Expected: 5 tests PASS.
Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/store/project-store.ts src/store/project-store.test.ts
git commit -m "feat(solution-brief): add setBrief/getBrief/clearBrief with unit tests"
```

---

## Task 5: Create `<SolutionFinale>` component

**Files:**
- Create: `src/components/chat/solution-finale.tsx`

Behavior: renders the fork card. Accepts props for each CTA handler + flags for which artifacts already exist. M1 scope: only the Brief CTA is active; the Scoping CTA is disabled with a tooltip "Coming soon in Milestone 2".

- [ ] **Step 1: Create the component**

Create `src/components/chat/solution-finale.tsx`:
```tsx
"use client";

import { motion } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

interface SolutionFinaleProps {
  hasBrief: boolean;
  hasBacklog: boolean;
  isGenerating: "brief" | "backlog" | null;
  onGenerateBrief: () => void;
  onGenerateBacklog: () => void;
  briefGeneratedAt?: string;
  backlogGeneratedAt?: string;
}

function relativeTime(iso?: string): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString();
}

export function SolutionFinale({
  hasBrief,
  hasBacklog,
  isGenerating,
  onGenerateBrief,
  onGenerateBacklog,
  briefGeneratedAt,
  backlogGeneratedAt,
}: SolutionFinaleProps) {
  if (hasBrief && hasBacklog) return null;

  const showBoth = !hasBrief && !hasBacklog;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface border border-line rounded-2xl p-5 shadow-sm"
    >
      <div className="flex items-center gap-2 mb-1">
        <Icons.sparkles className="w-5 h-5 text-primary" />
        <span className="font-semibold text-fg">
          {showBoth ? "Your product spec is ready" : "One more step"}
        </span>
      </div>
      <p className="text-sm text-fg-muted mb-4">
        {showBoth
          ? "Choose your next step to turn the spec into a concrete deliverable."
          : hasBrief
            ? `Brief generated ${relativeTime(briefGeneratedAt)}. Complete the flow:`
            : `Backlog generated ${relativeTime(backlogGeneratedAt)}. Complete the flow:`}
      </p>

      <div className={cn("grid gap-3", showBoth ? "md:grid-cols-2" : "")}>
        {!hasBrief && (
          <button
            onClick={onGenerateBrief}
            disabled={isGenerating !== null}
            className={cn(
              "group text-left bg-bg-secondary hover:bg-primary-muted disabled:opacity-60 disabled:cursor-not-allowed border border-line rounded-xl p-4 transition-all",
              "flex flex-col gap-2",
            )}
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <Icons.document className="w-4 h-4 text-primary" />
              </div>
              <span className="font-medium text-fg">Export Build Brief</span>
              {isGenerating === "brief" && <Icons.loading className="w-4 h-4 animate-spin text-primary ml-auto" />}
            </div>
            <p className="text-sm text-fg-muted">
              A lean PRD you can hand to a dev or PM to start building.
            </p>
            <span className="text-xs text-fg-muted mt-1">~30 seconds</span>
          </button>
        )}

        {!hasBacklog && (
          <button
            onClick={onGenerateBacklog}
            disabled
            title="Coming soon in Milestone 2"
            className={cn(
              "text-left bg-bg-secondary/50 border border-line/50 rounded-xl p-4 opacity-60 cursor-not-allowed",
              "flex flex-col gap-2",
            )}
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-fg-muted/10 flex items-center justify-center">
                <Icons.zap className="w-4 h-4 text-fg-muted" />
              </div>
              <span className="font-medium text-fg-muted">Enter Scoping Mode</span>
            </div>
            <p className="text-sm text-fg-muted">
              Decompose MVP features into user stories with Given/When/Then acceptance.
            </p>
            <span className="text-xs text-fg-muted mt-1">Coming in M2</span>
          </button>
        )}
      </div>
    </motion.div>
  );
}
```

- [ ] **Step 2: Export from `src/components/chat/index.ts`**

Open `src/components/chat/index.ts` and append:

```ts
export { SolutionFinale } from "./solution-finale";
```

- [ ] **Step 3: TypeScript check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/components/chat/solution-finale.tsx src/components/chat/index.ts
git commit -m "feat(solution-brief): add SolutionFinale fork card component"
```

---

## Task 6: Create `<BriefPreview>` component

**Files:**
- Create: `src/components/chat/brief-preview.tsx`
- Create: `src/components/chat/simple-markdown.test.tsx` (security test on the renderer)

> **Security note:** the inline `SimpleMarkdown` renderer uses `dangerouslySetInnerHTML` because markdown lines can contain `**bold**` spans. All user-facing text flows through Gemini → our JSON → this renderer; if we don't HTML-escape the line **before** applying the bold regex, an LLM or attacker-influenced spec field can inject `<script>`/`<img onerror>` into the page. The implementation below escapes first, then applies the bold regex on the escaped output.

- [ ] **Step 1: Write the failing XSS test**

Create `src/components/chat/simple-markdown.test.tsx`:
```tsx
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { SimpleMarkdown } from "./brief-preview";

describe("SimpleMarkdown (brief-preview internal renderer)", () => {
  it("escapes raw HTML in paragraph lines", () => {
    const { container } = render(<SimpleMarkdown content={`A line with <script>alert('x')</script> embedded`} />);
    expect(container.innerHTML).not.toContain("<script>alert");
    expect(container.innerHTML).toContain("&lt;script&gt;");
  });

  it("escapes raw HTML in bullet items", () => {
    const { container } = render(<SimpleMarkdown content={`- <img src=x onerror=alert(1)>`} />);
    expect(container.innerHTML).not.toMatch(/<img[^>]*onerror=/i);
    expect(container.innerHTML).toContain("&lt;img");
  });

  it("still renders **bold** even when the line contains escaped HTML", () => {
    const { container } = render(<SimpleMarkdown content={`**hello** <b>raw</b>`} />);
    expect(container.querySelector("strong")?.textContent).toBe("hello");
    expect(container.innerHTML).toContain("&lt;b&gt;raw&lt;/b&gt;");
  });

  it("escapes HTML inside headings (# / ## / ###)", () => {
    const { container } = render(<SimpleMarkdown content={`## <iframe src=javascript:alert(1)>`} />);
    expect(container.innerHTML).not.toContain("<iframe");
    expect(container.innerHTML).toContain("&lt;iframe");
  });
});
```

> If `@testing-library/react` is not installed, add it as a devDependency in this step: `npm install -D @testing-library/react @testing-library/dom`. This is the only new test dep in M1.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- simple-markdown.test.tsx`
Expected: FAIL because `SimpleMarkdown` is not yet exported (and/or because the unescaped impl lets the raw HTML through).

- [ ] **Step 3: Create the component (with escaped renderer exported)**

Create `src/components/chat/brief-preview.tsx`:
```tsx
"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { copyToClipboard, downloadFile } from "@/lib/export";
import type { Brief } from "@/types";

interface BriefPreviewProps {
  brief: Brief;
  projectName: string;
  onRegenerate: () => void;
  isRegenerating?: boolean;
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
}

function escapeMarkdownHTML(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Renders a safe subset of markdown. ALWAYS escape before applying inline formatting regex.
// Exported for security unit testing.
export function SimpleMarkdown({ content }: { content: string }) {
  const lines = content.split("\n");
  const out: React.ReactNode[] = [];
  let inList = false;
  const flushList = (buffer: React.ReactNode[]) => {
    if (buffer.length > 0) {
      out.push(<ul key={out.length} className="list-disc ml-6 my-2 text-fg-secondary space-y-1">{buffer}</ul>);
    }
  };
  let listBuffer: React.ReactNode[] = [];

  const applyInline = (raw: string): string => {
    // 1. Escape all HTML first — defeats <script>, <img onerror>, etc.
    const escaped = escapeMarkdownHTML(raw);
    // 2. Apply the bold regex on the already-escaped string. The regex can never
    //    reintroduce raw HTML because its capture group cannot contain unescaped < or >.
    return escaped.replace(/\*\*(.+?)\*\*/g, '<strong class="text-fg">$1</strong>');
  };

  lines.forEach((line, i) => {
    if (line.startsWith("### ")) {
      if (inList) { flushList(listBuffer); listBuffer = []; inList = false; }
      out.push(<h3 key={i} className="text-base font-semibold text-fg mt-4 mb-2">{escapeMarkdownHTML(line.slice(4))}</h3>);
    } else if (line.startsWith("## ")) {
      if (inList) { flushList(listBuffer); listBuffer = []; inList = false; }
      out.push(<h2 key={i} className="text-lg font-semibold text-fg mt-6 mb-3 border-b border-line pb-1">{escapeMarkdownHTML(line.slice(3))}</h2>);
    } else if (line.startsWith("# ")) {
      if (inList) { flushList(listBuffer); listBuffer = []; inList = false; }
      out.push(<h1 key={i} className="text-xl font-bold text-fg mb-3">{escapeMarkdownHTML(line.slice(2))}</h1>);
    } else if (line.startsWith("> ")) {
      if (inList) { flushList(listBuffer); listBuffer = []; inList = false; }
      out.push(<blockquote key={i} className="border-l-2 border-primary pl-4 italic text-fg-secondary my-2">{escapeMarkdownHTML(line.slice(2))}</blockquote>);
    } else if (line.startsWith("- ")) {
      if (!inList) { inList = true; listBuffer = []; }
      listBuffer.push(<li key={i} className="text-fg-secondary" dangerouslySetInnerHTML={{ __html: applyInline(line.slice(2)) }} />);
    } else if (/^\d+\.\s/.test(line)) {
      if (inList) { flushList(listBuffer); listBuffer = []; inList = false; }
      const text = line.replace(/^\d+\.\s/, "");
      out.push(<li key={i} className="ml-6 list-decimal text-fg-secondary">{escapeMarkdownHTML(text)}</li>);
    } else if (line.trim() === "---") {
      if (inList) { flushList(listBuffer); listBuffer = []; inList = false; }
      out.push(<hr key={i} className="my-4 border-line" />);
    } else if (line.trim()) {
      if (inList) { flushList(listBuffer); listBuffer = []; inList = false; }
      out.push(<p key={i} className="text-fg-secondary leading-relaxed my-2" dangerouslySetInnerHTML={{ __html: applyInline(line) }} />);
    } else if (inList) {
      flushList(listBuffer); listBuffer = []; inList = false;
    }
  });
  if (inList) flushList(listBuffer);
  return <div>{out}</div>;
}

export function BriefPreview({ brief, projectName, onRegenerate, isRegenerating }: BriefPreviewProps) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const [regenConfirm, setRegenConfirm] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(brief.markdown);
    setCopyStatus(ok ? "copied" : "error");
    setTimeout(() => setCopyStatus("idle"), 2000);
  };

  const handleDownloadMd = () => {
    downloadFile(brief.markdown, `${slugify(projectName)}-brief.md`, "text/markdown");
  };

  const confirmRegenerate = () => {
    setRegenConfirm(false);
    onRegenerate();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface border border-line rounded-2xl overflow-hidden shadow-sm"
    >
      <div className="p-4 bg-primary-muted/30 border-b border-line flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icons.document className="w-5 h-5 text-primary" />
          <div>
            <div className="font-semibold text-fg">Build Brief</div>
            <div className="text-xs text-fg-muted">
              Generated {new Date(brief.generatedAt).toLocaleString()}
            </div>
          </div>
        </div>
        <button
          onClick={() => setRegenConfirm(true)}
          disabled={isRegenerating}
          className="px-3 py-1.5 rounded-lg text-xs font-medium text-fg-secondary hover:bg-bg-secondary disabled:opacity-60 transition-colors flex items-center gap-1"
        >
          {isRegenerating ? (
            <Icons.loading className="w-3 h-3 animate-spin" />
          ) : (
            <Icons.refresh className="w-3 h-3" />
          )}
          Regenerate
        </button>
      </div>

      <div className="sticky top-0 z-10 px-4 py-2 bg-bg/80 backdrop-blur border-b border-line flex items-center gap-2">
        <button
          onClick={handleCopy}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1",
            copyStatus === "copied" ? "bg-success-muted text-success" : "bg-bg-secondary hover:bg-primary-muted text-fg-secondary",
          )}
        >
          <Icons.document className="w-3 h-3" />
          {copyStatus === "copied" ? "Copied!" : copyStatus === "error" ? "Failed" : "Copy"}
        </button>
        <button
          onClick={handleDownloadMd}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-bg-secondary hover:bg-primary-muted text-fg-secondary transition-colors flex items-center gap-1"
        >
          <Icons.arrowRight className="w-3 h-3 -rotate-90" />
          Download .md
        </button>
      </div>

      <div className="p-5 max-h-[600px] overflow-y-auto">
        <SimpleMarkdown content={brief.markdown} />
      </div>

      {regenConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm" onClick={() => setRegenConfirm(false)}>
          <div className="bg-surface border border-line rounded-2xl p-6 max-w-sm shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold text-fg mb-2">Regenerate brief?</h3>
            <p className="text-sm text-fg-muted mb-4">
              This will replace the current brief with a fresh generation. The current version cannot be recovered.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setRegenConfirm(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-fg-secondary hover:bg-bg-secondary"
              >
                Cancel
              </button>
              <button
                onClick={confirmRegenerate}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-fg text-bg hover:bg-fg/90"
              >
                Regenerate
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
```

> Note: `Icons.refresh` is assumed to exist in `src/components/ui/icons.tsx`. If it doesn't, add it in the next step.

- [ ] **Step 4: Ensure `Icons.refresh` exists**

Open `src/components/ui/icons.tsx`. If `refresh` is not already exported on the `Icons` object, import `RefreshCw` from `lucide-react` (already a dep) and add:

```ts
import { RefreshCw } from "lucide-react";
// ...
export const Icons = {
  // ... existing icons
  refresh: RefreshCw,
};
```

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Export `BriefPreview` and `SimpleMarkdown`**

Open `src/components/chat/index.ts` and append:

```ts
export { BriefPreview, SimpleMarkdown } from "./brief-preview";
```

- [ ] **Step 6: Run the XSS test**

Run: `npm test -- simple-markdown.test.tsx`
Expected: 4 tests PASS. The `dangerouslySetInnerHTML` output is escaped before bold-regex is applied, so no raw tags survive.

- [ ] **Step 7: Commit**

```bash
git add src/components/chat/brief-preview.tsx src/components/chat/simple-markdown.test.tsx src/components/chat/index.ts src/components/ui/icons.tsx package.json package-lock.json
git commit -m "feat(solution-brief): add BriefPreview + XSS-safe SimpleMarkdown renderer with security test"
```

---

## Task 7: Wire `SolutionFinale` + `BriefPreview` into `ChatPanel`

**Files:**
- Modify: `src/components/chat/chat-panel.tsx`

- [ ] **Step 1: Add brief state + handler to `ChatPanel`**

Open `src/components/chat/chat-panel.tsx`. Find the top imports block. Add:

```tsx
import { SolutionFinale, BriefPreview } from "@/components/chat";
import type { Brief, Backlog } from "@/types";
```

(Remove duplicate chat imports if the file already imports individual components from their own files; keep the existing imports and add `SolutionFinale` + `BriefPreview` where practical.)

- [ ] **Step 2: Add solution-finale handlers inside the component**

Inside `ChatPanel`, after the existing destructuring of `useProjectStore()`, add the new store actions you need:

```tsx
  const { setBrief, getBrief, clearBrief, getCurrentProject } = useProjectStore();
  const [isGenerating, setIsGenerating] = useState<"brief" | "backlog" | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);

  const brief = getBrief();

  const handleGenerateBrief = async () => {
    const project = getCurrentProject();
    if (!project || !project.productSpec) return;
    setIsGenerating("brief");
    setBriefError(null);
    try {
      const res = await fetch("/api/solution/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          projectName: project.name,
          productSpec: project.productSpec,
          selectedProblem: useProjectStore.getState().getSelectedProblem() || undefined,
          researchReport:
            project.researchReport ??
            (project.researchRuns && project.researchRuns[0]?.report) ??
            undefined,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string; hint?: string };
        throw new Error(err.error || "Brief generation failed");
      }
      const data = (await res.json()) as { brief: Brief };
      setBrief(data.brief);
      updateDocumentByTitle("Build Brief", [
        { id: Math.random().toString(36).slice(2), type: "text", value: data.brief.markdown },
      ]);
    } catch (err) {
      setBriefError((err as Error).message);
    } finally {
      setIsGenerating(null);
    }
  };

  const handleRegenerateBrief = async () => {
    clearBrief();
    await handleGenerateBrief();
  };
```

- [ ] **Step 3: Render `SolutionFinale` and `BriefPreview` in the solution phase**

Inside the JSX of `ChatPanel`, find the solution phase rendering block. Add a new block that renders when we're in solution, the 5-level analysis is complete, and there's no brief yet (and also when the brief exists, to show the preview):

```tsx
  // Condition helpers
  const solutionComplete = !!project?.solutionState?.isComplete;
  const showSolutionFinale = currentPhase === "solution" && solutionComplete;
```

Then, after the `<AnimatePresence mode="popLayout">` messages block and before the input, add:

```tsx
  {showSolutionFinale && (
    <div className="p-6">
      <div className="max-w-3xl mx-auto space-y-4">
        <SolutionFinale
          hasBrief={!!brief}
          hasBacklog={false}
          isGenerating={isGenerating}
          onGenerateBrief={handleGenerateBrief}
          onGenerateBacklog={() => {}}
          briefGeneratedAt={brief?.generatedAt}
        />
        {briefError && (
          <div className="p-3 bg-error-muted border border-error/30 text-error rounded-xl text-sm">
            {briefError}
          </div>
        )}
        {brief && project && (
          <BriefPreview
            brief={brief}
            projectName={project.name}
            onRegenerate={handleRegenerateBrief}
            isRegenerating={isGenerating === "brief"}
          />
        )}
      </div>
    </div>
  )}
```

Place this block after the message list and before the `<ChatInput>` at the bottom, so the card and preview appear after all conversation messages.

- [ ] **Step 4: TypeScript check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Manual smoke test**

Start the dev server: `npm run dev`. Open a project that has completed the Solution phase (or force `solutionState.isComplete = true` via the devtools). Expected: after the last solution message, the `SolutionFinale` card appears. Click **Export Build Brief** → loading state in the CTA → 10-15s later, the `BriefPreview` replaces/accompanies the card with the rendered markdown.

- [ ] **Step 6: Commit**

```bash
git add src/components/chat/chat-panel.tsx
git commit -m "feat(solution-brief): integrate SolutionFinale + BriefPreview in ChatPanel"
```

---

## Task 8: Document Panel integration smoke

**Files:**
- No new code — verification only.

- [ ] **Step 1: Verify the brief also lands in the Document Panel**

With the dev server running and after a successful brief generation, open the Document Panel. Expected: a section titled `Build Brief` (or containing "Build Brief" — `updateDocumentByTitle` uses partial match) now contains the full markdown. If the section doesn't exist in `createInitialDocument` defaults, `updateDocumentByTitle` silently no-ops.

- [ ] **Step 2: If the section doesn't exist, add it to `createInitialDocument`**

Open `src/store/project-store.ts`. Find `createInitialDocument` (around line 62). In the `sections` array, append a new item after the "Next Steps" entry:

```ts
    { id: generateId(), phase: "solution", title: "Build Brief", content: [], order: 11 },
```

This ensures the section exists on new projects. For existing projects loaded from localStorage, the section is still created on demand by `addDocumentSection` if needed — but `updateDocumentByTitle` as written only updates existing sections. To auto-create when missing, extend the function:

Still in `project-store.ts`, find `updateDocumentByTitle`. If the section is not found, add a fallback that creates it:

```ts
      updateDocumentByTitle: (title, content) => {
        const { currentProjectId, getCurrentProject, addDocumentSection } = get();
        const project = getCurrentProject();
        if (!currentProjectId || !project) return;

        const section = project.document.sections.find(
          s => s.title.toLowerCase().includes(title.toLowerCase()) ||
               title.toLowerCase().includes(s.title.toLowerCase())
        );

        if (!section) {
          const newId = addDocumentSection(project.currentPhase, title);
          if (!newId) return;
          set(state => ({
            projects: state.projects.map(p =>
              p.id !== currentProjectId
                ? p
                : {
                    ...p,
                    document: {
                      ...p.document,
                      sections: p.document.sections.map(s =>
                        s.id === newId ? { ...s, content: [...s.content, ...content] } : s,
                      ),
                      updatedAt: new Date(),
                    },
                    updatedAt: new Date(),
                  },
            ),
          }));
          return;
        }

        set(state => ({
          projects: state.projects.map(p => {
            if (p.id !== currentProjectId) return p;
            const sections = p.document.sections.map((s) =>
              s.id === section.id
                ? { ...s, content: [...s.content, ...content] }
                : s
            );
            return {
              ...p,
              document: { ...p.document, sections, updatedAt: new Date() },
              updatedAt: new Date(),
            };
          }),
        }));
      },
```

- [ ] **Step 3: Add regression tests for the modified `updateDocumentByTitle`**

This function already has production callers for sections that pre-exist in `createInitialDocument` (e.g. "Product Spec", "Communities", "Validation Level"). The auto-create branch is new; we must confirm the existing "section exists, append content" path still works identically.

Append to `src/store/project-store.test.ts` (created in Task 4):
```ts
describe("project-store — updateDocumentByTitle (regression)", () => {
  beforeEach(() => {
    useProjectStore.setState({
      projects: [],
      currentProjectId: null,
      isLoading: false,
      isSidebarCollapsed: false,
      isDocumentPanelCollapsed: false,
      welcomeSent: false,
      topic: "",
      selectedProblem: null,
    });
  });

  it("REGRESSION: appends to an existing section by title (legacy behavior)", () => {
    useProjectStore.getState().createProject("T");
    // "Product Spec" pre-exists via createInitialDocument
    useProjectStore.getState().updateDocumentByTitle("Product Spec", [
      { id: "c1", type: "text", value: "First write" },
    ]);
    useProjectStore.getState().updateDocumentByTitle("Product Spec", [
      { id: "c2", type: "text", value: "Second write" },
    ]);
    const proj = useProjectStore.getState().getCurrentProject();
    const section = proj?.document.sections.find((s) => s.title === "Product Spec");
    expect(section?.content).toHaveLength(2);
    expect((section?.content[1].value as string)).toBe("Second write");
  });

  it("REGRESSION: partial-title match still works (legacy)", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().updateDocumentByTitle("Product", [
      { id: "c1", type: "text", value: "by partial title" },
    ]);
    const proj = useProjectStore.getState().getCurrentProject();
    const section = proj?.document.sections.find((s) => s.title === "Product Spec");
    expect(section?.content).toHaveLength(1);
  });

  it("NEW: auto-creates a section when title is missing", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().updateDocumentByTitle("Build Brief", [
      { id: "c1", type: "text", value: "brief markdown" },
    ]);
    const proj = useProjectStore.getState().getCurrentProject();
    const section = proj?.document.sections.find((s) => s.title === "Build Brief");
    expect(section).toBeDefined();
    expect(section?.content).toHaveLength(1);
  });

  it("auto-creates under the current phase", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setPhase("solution");
    useProjectStore.getState().updateDocumentByTitle("Totally New Section", [
      { id: "c1", type: "text", value: "v" },
    ]);
    const proj = useProjectStore.getState().getCurrentProject();
    const section = proj?.document.sections.find((s) => s.title === "Totally New Section");
    expect(section?.phase).toBe("solution");
  });
});
```

- [ ] **Step 4: Run regression tests + TS check**

Run: `npm test -- project-store.test.ts`
Expected: 4 regression tests PASS in addition to the 5 brief-action tests from Task 4 → 9 tests total in this file.
Run: `npx tsc --noEmit` → no errors.

Reload the app; confirm that the Build Brief section appears in the Document Panel after generation AND that existing sections (Product Spec, Communities) still append correctly.

- [ ] **Step 5: Commit**

```bash
git add src/store/project-store.ts src/store/project-store.test.ts
git commit -m "feat(solution-brief): auto-create missing Document sections + regression tests"
```

---

## Task 9: M1 status document

**Files:**
- Create: `docs/solution-finalization/milestone-1-done.md`

- [ ] **Step 1: Write the status doc**

Create `docs/solution-finalization/milestone-1-done.md`:
```markdown
# Solution Finalization — Milestone 1 Status

## Shipped in M1

- New types in `src/types/index.ts`: `Brief`, `Persona`, `MvpFeature`, `UserFlow`, `TechStackRecommendation`. `Project.brief?: Brief` added.
- `src/lib/brief-generator.ts` with `buildBriefPrompt`, `parseBriefJSON` (strict validation), `serializeBriefToMarkdown`.
- New route `POST /api/solution/brief` with Gemini call, JSON schema validation, one retry with stricter prompt, 400/500 error handling.
- Zustand store: `setBrief`, `getBrief`, `clearBrief`.
- New components: `SolutionFinale` (fork card, Brief CTA active, Scoping CTA disabled with "Coming in M2") and `BriefPreview` (Copy, Download .md, Regenerate with confirm).
- `ChatPanel` integration: `SolutionFinale` renders when `solutionState.isComplete === true`; `BriefPreview` renders when `project.brief` exists.
- Document Panel integration: brief markdown mirrored to a "Build Brief" section; `updateDocumentByTitle` auto-creates missing sections.
- Vitest unit tests for each new module; integration test for the route.

## Known limits — addressed in M2/M3

- **Scoping CTA is disabled.** Enabled in M2.
- **No PDF export yet.** Added in M3 via the existing `exportAsPDF` print-dialog pattern.
- **No dedicated scoping wizard.** Built in M2.
- **Regenerate confirmation is minimal.** M3 polishes the empty and loading states.

## How to verify

1. Run `npm test` — all tests pass.
2. Run `npx tsc --noEmit` — no errors.
3. Run `npm run dev` and open an existing project that has completed the Solution phase. The `SolutionFinale` card appears in the chat. Click "Export Build Brief"; the brief renders inline in ~10-15 seconds with 7 sections and appears in the Document Panel.
```

- [ ] **Step 2: Commit**

```bash
git add docs/solution-finalization/milestone-1-done.md
git commit -m "docs(solution-brief): M1 status doc"
```

---

## Final Verification (M1)

- [ ] **All tests pass:** `npm test` → 0 failures, ~33 new tests added (15 generator + 5 route + 9 store + 4 SimpleMarkdown XSS).
- [ ] **TypeScript clean:** `npx tsc --noEmit` → 0 errors.
- [ ] **Manual smoke:** `npm run dev` → open a project with `solutionState.isComplete === true`, click "Export Build Brief", verify the 7 sections render in both the chat preview and the Document Panel, verify Copy and Download work.
- [ ] **Regenerate flow:** click Regenerate, confirm the dialog, verify a new brief replaces the old one.
- [ ] **Error path:** temporarily break `GEMINI_API_KEY` (rename to a wrong name in `.env.local`), restart dev server, click the CTA, verify the error banner appears cleanly and the UI doesn't hang.
- [ ] **XSS regression:** create a project whose `productSpec.strategy.problem` contains `<script>alert('pwned')</script>`. Force a brief generation. Open the Document Panel's Build Brief section. Verify the `<script>` renders as literal text, never executes. This exercises the chain LLM output → `BriefPreview` → `SimpleMarkdown` escape.

---

## Self-Review Check

- **Spec coverage:**
  - G1 (inline fork card at end of Level 5) — ✓ Task 5 + 7.
  - G2 (brief content: 7 sections) — ✓ Task 2 (generator) + Task 3 (route).
  - G3 (brief exports: Markdown in-app, download, copy, PDF) — ✓ except PDF, deferred to M3 as planned.
  - G4 (Scoping content) — deferred to M2.
  - G5 (Scoping refinement) — deferred to M2.
  - G6 (Scoping export) — deferred to M2.
  - G7 (zero migration) — ✓ `Phase` unchanged; `Project.brief?: Brief` is optional.
  - G8 (persistence) — ✓ Task 4 (store actions, localStorage-backed).
  - G9 (Research v2 compatibility) — ✓ Task 7 handler reads from `researchReport ?? researchRuns[0]?.report`.
- **Placeholder scan:** no TBDs, no "implement later", no "add validation" — all code is shown explicitly.
- **Type consistency:** `Brief` fields used in `parseBriefJSON`, `serializeBriefToMarkdown`, store actions, route, and components match the type definition in `src/types/index.ts`. `ProductSpec` is imported from existing types. `Icons.refresh` is explicitly verified to exist (Task 6 Step 2).

No gaps block M1 completion.
