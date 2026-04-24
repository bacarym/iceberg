# Solution Finalization — Milestone 2 (Scoping) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clicking "Enter Scoping Mode" in `SolutionFinale` generates a Backlog of 5-15 user stories (each with Given/When/Then acceptance criteria) from the MVP features. A `ScopingWizard` lets the user navigate stories one-by-one, edit inline, split a story, regenerate its AC, or delete it. A table-view toggle shows all stories at once. Markdown export groups stories by priority.

**Architecture:** Add Backlog/Story/AC types. Add a `scoping-generator.ts` library mirroring `brief-generator.ts`. Add `POST /api/solution/scoping` (draft) and `POST /api/solution/scoping/refine` (single-story regen/split/refine). Extend the store with per-story mutation actions. Add one big component `<ScopingWizard>` with two internal modes (wizard + table). Add a markdown export helper in `src/lib/export.ts`.

**Tech Stack:** Next.js 16, React 19, TypeScript 5, Tailwind 4, Zustand 5, Vitest, Gemini API. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-04-24-solution-brief-scoping-design.md` (§6 types, §7.3 UI, §9.2-9.3 API, §10.2-10.3 prompts, §11.4 export).

**Dependency:** Milestone 1 (`Brief` types and `brief-generator.ts` patterns) should be merged before starting M2. M2 follows similar patterns for the generator/route/store layers.

---

## Conventions

- Same as M1: cwd `/Users/bacary.mbaye/Documents/iceberg-main`, branch `research-v2`, TDD cycle, each task ends with a commit.
- Gemini: `process.env.GEMINI_MODEL ?? "gemini-2.0-flash"`.
- Story IDs: `story_<short>`. AC IDs: `ac_<short>`. Generate via `Math.random().toString(36).slice(2, 8) + Date.now().toString(36)`.

---

## Task 1: Add Backlog types

**Files:**
- Modify: `src/types/index.ts`

> QA note: like M1 Task 1, we skip a standalone `backlog.test.ts` of type-construction "tests" — `tsc --noEmit` is the authoritative gate and the generator/route/store tests exercise the types via real behavior.

- [ ] **Step 1: Append types to `src/types/index.ts`**

In the same "Solution Finalization" block added by M1 Task 1, append after `Brief`:

```ts
export interface AcceptanceCriterion {
  id: string;
  given: string;
  when: string;
  then: string;
}

export interface BacklogStory {
  id: string;
  featureId?: string;
  title: string;
  description?: string;
  acceptanceCriteria: AcceptanceCriterion[];
  priority: "P0" | "P1" | "P2";
  estimate?: "XS" | "S" | "M" | "L" | "XL";
}

export interface Backlog {
  id: string;
  projectId: string;
  generatedAt: string;
  stories: BacklogStory[];
}
```

And extend `Project`:
```ts
export interface Project {
  // ... existing fields (including brief?: Brief from M1)
  backlog?: Backlog;
  // ... rest
}
```

- [ ] **Step 2: TS check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/types/index.ts
git commit -m "feat(solution-scoping): add Backlog, BacklogStory, AcceptanceCriterion types"
```

---

## Task 2: Implement `scoping-generator.ts`

**Files:**
- Create: `src/lib/scoping-generator.ts`
- Create: `src/lib/scoping-generator.test.ts`

Exposes:
- `buildScopingPrompt(input)` — for the initial backlog draft
- `buildRefinePrompt(story, action, context)` — for single-story refinement
- `parseBacklogJSON(raw, projectId)` — validates + assigns IDs
- `parseRefinedStoryJSON(raw, action)` — validates single-story or split output

- [ ] **Step 1: Write the failing test**

Create `src/lib/scoping-generator.test.ts`:
```ts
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
      const p = buildScopingPrompt({
        projectName: "X",
        mvpFeatures: mockFeatures,
        productSpec: mockSpec,
      });
      expect(p).toContain("Wallet picker");
      expect(p).toContain("Setup guide");
      expect(p).toContain("B2C");
    });

    it("requests strict JSON array", () => {
      const p = buildScopingPrompt({
        projectName: "X",
        mvpFeatures: mockFeatures,
        productSpec: mockSpec,
      });
      expect(p.toLowerCase()).toContain("strict json");
    });
  });

  describe("buildRefinePrompt", () => {
    it("regenerate-ac asks for fresh AC only", () => {
      const p = buildRefinePrompt(mockStory, "regenerate-ac", { productSpec: mockSpec });
      expect(p).toContain("regenerate");
      expect(p).toContain("As a user I want to pick");
    });

    it("split asks for 2 stories", () => {
      const p = buildRefinePrompt(mockStory, "split", { productSpec: mockSpec });
      expect(p).toContain("2 stories");
    });

    it("refine-title asks for better title", () => {
      const p = buildRefinePrompt(mockStory, "refine-title", { productSpec: mockSpec });
      expect(p.toLowerCase()).toContain("title");
    });
  });

  describe("parseBacklogJSON", () => {
    const validArray = JSON.stringify([
      {
        featureId: "f1",
        title: "As a user I want X so that Y",
        description: "desc",
        acceptanceCriteria: [
          { given: "G", when: "W", then: "T" },
        ],
        priority: "P0",
        estimate: "M",
      },
      {
        featureId: "f2",
        title: "As an admin I want Z so that W",
        acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
        priority: "P1",
      },
    ]);

    it("parses valid array, assigns IDs", () => {
      const bk = parseBacklogJSON(validArray, "proj_1");
      expect(bk).not.toBeNull();
      expect(bk?.stories).toHaveLength(2);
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
      const bad = JSON.stringify([{ title: "t", priority: "P0" }]);
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("rejects story with invalid priority (e.g. P3)", () => {
      const bad = JSON.stringify([{
        title: "t",
        priority: "P3",
        acceptanceCriteria: [{ given: "g", when: "w", then: "t" }],
      }]);
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("rejects AC missing a required field (when/then)", () => {
      const bad = JSON.stringify([{
        title: "t",
        priority: "P0",
        acceptanceCriteria: [{ given: "only given" }],
      }]);
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("rejects non-string title", () => {
      const bad = JSON.stringify([{
        title: 42,
        priority: "P0",
        acceptanceCriteria: [{ given: "g", when: "w", then: "t" }],
      }]);
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("rejects a root-level object (must be array)", () => {
      const bad = JSON.stringify({ stories: [] });
      expect(parseBacklogJSON(bad, "p")).toBeNull();
    });

    it("tolerates missing optional fields (description, estimate, featureId)", () => {
      const minimal = JSON.stringify([{
        title: "t",
        priority: "P0",
        acceptanceCriteria: [{ given: "g", when: "w", then: "t" }],
      }]);
      const bk = parseBacklogJSON(minimal, "p");
      expect(bk).not.toBeNull();
      expect(bk?.stories[0].description).toBeUndefined();
      expect(bk?.stories[0].estimate).toBeUndefined();
      expect(bk?.stories[0].featureId).toBeUndefined();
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
        {
          title: "Story A",
          priority: "P0",
          acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
        },
        {
          title: "Story B",
          priority: "P0",
          acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
        },
      ]);
      const out = parseRefinedStoryJSON(raw, "split", mockStory);
      expect(out).toHaveLength(2);
      expect(out?.[0].id).not.toBe("story_1");
      expect(out?.[1].id).not.toBe("story_1");
      expect(out?.[0].featureId).toBe(mockStory.featureId);
    });

    it("refine-title returns the same story with new title", () => {
      const raw = JSON.stringify({ title: "Better title" });
      const out = parseRefinedStoryJSON(raw, "refine-title", mockStory);
      expect(out?.[0].title).toBe("Better title");
      expect(out?.[0].acceptanceCriteria).toEqual(mockStory.acceptanceCriteria);
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- scoping-generator.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `scoping-generator.ts`**

Create `src/lib/scoping-generator.ts`:
```ts
import type {
  AcceptanceCriterion,
  Backlog,
  BacklogStory,
  MvpFeature,
  ProductSpec,
  ResearchProblem,
} from "@/types";

export interface BuildScopingPromptInput {
  projectName: string;
  mvpFeatures: MvpFeature[];
  productSpec: ProductSpec;
  selectedProblem?: ResearchProblem;
}

export type RefineAction = "regenerate-ac" | "split" | "refine-title";

export interface RefineContext {
  productSpec: ProductSpec;
  relatedFeature?: MvpFeature;
  otherStoryTitles?: string[];
}

function shortId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

function stripFences(raw: string): string {
  let clean = raw.trim();
  if (clean.startsWith("```")) {
    clean = clean.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  }
  return clean;
}

export function buildScopingPrompt(input: BuildScopingPromptInput): string {
  const { projectName, mvpFeatures, productSpec, selectedProblem } = input;
  const featuresBlock = mvpFeatures
    .map((f) => `- ${f.title} (${f.priority}) [id:${f.id}] — ${f.description}`)
    .join("\n");

  return `You are a senior product manager breaking MVP features into user stories.

PROJECT: ${projectName}
${selectedProblem ? `PROBLEM: ${selectedProblem.problem} (intensity ${selectedProblem.intensity}/10)` : ""}

PRODUCT SPEC HIGHLIGHTS:
- Customer: ${productSpec.strategy.customer}
- Business model: ${productSpec.strategy.businessModel}
- Core flow: ${productSpec.coreMechanics.flow}
- Format: ${productSpec.userExperience.format}

MVP FEATURES (each feature should get 1-3 stories):
${featuresBlock}

---

YOUR TASK: Produce a story-by-story backlog as a STRICT JSON ARRAY (no prose, no markdown fences):

[
  {
    "featureId": "<id from the features block above>",
    "title": "As a <persona>, I want <action>, so that <outcome>",
    "description": "1-sentence optional context",
    "acceptanceCriteria": [
      { "given": "...", "when": "...", "then": "..." }
    ],
    "priority": "P0" | "P1" | "P2",
    "estimate": "XS" | "S" | "M" | "L" | "XL"
  }
]

CONSTRAINTS:
- Total: 5 to 15 stories.
- Each feature from the list must produce 1-3 stories.
- Story priority inherits its feature's priority (unless there's a clear reason to bump down).
- 2-4 acceptance criteria per story.
- Titles MUST follow "As a X, I want Y, so that Z" format.
- Return STRICT JSON only.`;
}

export function buildRefinePrompt(
  story: BacklogStory,
  action: RefineAction,
  context: RefineContext,
): string {
  const storyBlock = `
CURRENT STORY:
- title: "${story.title}"
- priority: ${story.priority}
- description: ${story.description ?? "(none)"}
- current AC (${story.acceptanceCriteria.length}):
${story.acceptanceCriteria.map((ac) => `  - Given ${ac.given} / When ${ac.when} / Then ${ac.then}`).join("\n")}
`;

  const contextBlock = `
PRODUCT CONTEXT:
- Customer: ${context.productSpec.strategy.customer}
- Core flow: ${context.productSpec.coreMechanics.flow}
${context.relatedFeature ? `- Feature: ${context.relatedFeature.title} — ${context.relatedFeature.description}` : ""}
${context.otherStoryTitles && context.otherStoryTitles.length > 0 ? `- Other stories in this backlog (avoid duplication): ${context.otherStoryTitles.slice(0, 10).join(" | ")}` : ""}
`;

  if (action === "regenerate-ac") {
    return `You are refining a user story's acceptance criteria.

${contextBlock}
${storyBlock}

TASK: Keep the title and description exactly as-is. Regenerate 2-4 fresh Given/When/Then acceptance criteria that are:
- more specific and testable than the current ones
- cover edge cases the current AC missed

Return STRICT JSON only (single object, no array):
{
  "title": "<unchanged>",
  "priority": "${story.priority}",
  "acceptanceCriteria": [
    { "given": "...", "when": "...", "then": "..." }
  ]
}`;
  }

  if (action === "split") {
    return `You are splitting one user story into 2 smaller stories.

${contextBlock}
${storyBlock}

TASK: Produce 2 stories that together cover the current story's scope without overlap. Each must be independently deliverable.

Return STRICT JSON only (array of exactly 2 objects):
[
  {
    "title": "As a <persona>, I want <narrower action>, so that <outcome>",
    "priority": "${story.priority}",
    "acceptanceCriteria": [{ "given": "...", "when": "...", "then": "..." }]
  },
  {
    "title": "As a <persona>, I want <complementary action>, so that <outcome>",
    "priority": "${story.priority}",
    "acceptanceCriteria": [{ "given": "...", "when": "...", "then": "..." }]
  }
]`;
  }

  // refine-title
  return `You are improving a user story's title.

${contextBlock}
${storyBlock}

TASK: Rewrite the title in clean "As a X, I want Y, so that Z" format. Keep the acceptance criteria and priority untouched.

Return STRICT JSON only (single object):
{
  "title": "As a ..., I want ..., so that ..."
}`;
}

function isACArray(v: unknown): v is Array<{ given: string; when: string; then: string }> {
  return (
    Array.isArray(v) &&
    v.every(
      (x) =>
        x &&
        typeof x === "object" &&
        typeof (x as { given?: unknown }).given === "string" &&
        typeof (x as { when?: unknown }).when === "string" &&
        typeof (x as { then?: unknown }).then === "string",
    )
  );
}

function attachACIds(
  acs: Array<{ given: string; when: string; then: string }>,
): AcceptanceCriterion[] {
  return acs.map((ac) => ({ id: shortId("ac"), given: ac.given, when: ac.when, then: ac.then }));
}

function isStoryShape(v: unknown): v is {
  title: string;
  priority: "P0" | "P1" | "P2";
  acceptanceCriteria: Array<{ given: string; when: string; then: string }>;
  featureId?: string;
  description?: string;
  estimate?: "XS" | "S" | "M" | "L" | "XL";
} {
  if (!v || typeof v !== "object") return false;
  const s = v as {
    title?: unknown;
    priority?: unknown;
    acceptanceCriteria?: unknown;
  };
  return (
    typeof s.title === "string" &&
    s.title.length > 0 &&
    (s.priority === "P0" || s.priority === "P1" || s.priority === "P2") &&
    isACArray(s.acceptanceCriteria)
  );
}

export function parseBacklogJSON(raw: string, projectId: string): Backlog | null {
  let arr: unknown;
  try {
    arr = JSON.parse(stripFences(raw));
  } catch {
    return null;
  }
  if (!Array.isArray(arr) || arr.length === 0) return null;
  if (!arr.every(isStoryShape)) return null;

  const stories: BacklogStory[] = arr.map((s) => ({
    id: shortId("story"),
    featureId: typeof s.featureId === "string" ? s.featureId : undefined,
    title: s.title,
    description: typeof s.description === "string" ? s.description : undefined,
    acceptanceCriteria: attachACIds(s.acceptanceCriteria),
    priority: s.priority,
    estimate: s.estimate,
  }));

  return {
    id: shortId("bkl"),
    projectId,
    generatedAt: new Date().toISOString(),
    stories,
  };
}

export function parseRefinedStoryJSON(
  raw: string,
  action: RefineAction,
  original: BacklogStory,
): BacklogStory[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFences(raw));
  } catch {
    return null;
  }

  if (action === "split") {
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;
    if (!parsed.every(isStoryShape)) return null;
    return parsed.map((s) => ({
      id: shortId("story"),
      featureId: original.featureId,
      title: s.title,
      description: typeof s.description === "string" ? s.description : undefined,
      acceptanceCriteria: attachACIds(s.acceptanceCriteria),
      priority: s.priority ?? original.priority,
      estimate: original.estimate,
    }));
  }

  if (action === "regenerate-ac") {
    if (!parsed || typeof parsed !== "object") return null;
    const p = parsed as { acceptanceCriteria?: unknown };
    if (!isACArray(p.acceptanceCriteria)) return null;
    return [
      {
        ...original,
        acceptanceCriteria: attachACIds(p.acceptanceCriteria),
      },
    ];
  }

  // refine-title
  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as { title?: unknown };
  if (typeof p.title !== "string" || p.title.length === 0) return null;
  return [{ ...original, title: p.title }];
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- scoping-generator.test.ts`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scoping-generator.ts src/lib/scoping-generator.test.ts
git commit -m "feat(solution-scoping): add scoping-generator (draft + refine prompts + parsers)"
```

---

## Task 3: `POST /api/solution/scoping` route

**Files:**
- Create: `src/app/api/solution/scoping/route.ts`
- Create: `src/app/api/solution/scoping/route.test.ts`

Mirrors the shape of the brief route. Accepts `projectId`, `projectName`, `productSpec`, `mvpFeatures` (optional — if absent, derive a minimal list from `productSpec.coreMechanics`), and `selectedProblem` (optional).

- [ ] **Step 1: Write the failing test**

Create `src/app/api/solution/scoping/route.test.ts`:
```ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "./route";
import type { ProductSpec } from "@/types";

const mockSpec: ProductSpec = {
  strategy: { customer: "B2C", problem: "P", businessModel: "Aff", successMetric: "M" },
  userExperience: { trigger: "T", format: "Widget", tracking: "I" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "A", roiProof: "R" },
};

const validArray = [
  {
    featureId: "f1",
    title: "As a user I want X so that Y",
    acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
    priority: "P0",
  },
  {
    featureId: "f2",
    title: "As a user I want Z so that W",
    acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
    priority: "P1",
  },
];

function geminiResp(payload: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
    { status: 200 },
  );
}

function req(body: unknown) {
  return new Request("http://localhost/api/solution/scoping", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/solution/scoping", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("happy path: returns Backlog with at least 1 story", async () => {
    fetchMock.mockResolvedValueOnce(geminiResp(validArray));
    const res = await POST(
      req({
        projectId: "p1",
        projectName: "T",
        productSpec: mockSpec,
        mvpFeatures: [
          { id: "f1", title: "F1", priority: "P0", description: "d" },
          { id: "f2", title: "F2", priority: "P1", description: "d" },
        ],
      }),
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.backlog.stories).toHaveLength(2);
  });

  it("retries once with stricter prompt then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(geminiResp("garbage"))
      .mockResolvedValueOnce(geminiResp(validArray));
    const res = await POST(
      req({ projectId: "p1", projectName: "T", productSpec: mockSpec, mvpFeatures: [] }),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 500 when both attempts fail", async () => {
    fetchMock.mockResolvedValue(geminiResp("garbage"));
    const res = await POST(
      req({ projectId: "p1", projectName: "T", productSpec: mockSpec, mvpFeatures: [] }),
    );
    expect(res.status).toBe(500);
  });

  it("returns 400 on missing projectId or productSpec", async () => {
    const res = await POST(req({ projectName: "T" }));
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `npm test -- scoping/route.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement the route**

Create `src/app/api/solution/scoping/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import {
  buildScopingPrompt,
  parseBacklogJSON,
} from "@/lib/scoping-generator";
import type { MvpFeature, ProductSpec, ResearchProblem } from "@/types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";

interface RequestBody {
  projectId: string;
  projectName: string;
  productSpec: ProductSpec;
  mvpFeatures?: MvpFeature[];
  selectedProblem?: ResearchProblem;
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
        temperature: 0.5,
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

function deriveMinimalFeatures(spec: ProductSpec): MvpFeature[] {
  return [
    {
      id: "derived-core-flow",
      title: "Core flow",
      priority: "P0",
      description: spec.coreMechanics.flow,
    },
    {
      id: "derived-results",
      title: "Results display",
      priority: "P0",
      description: spec.resultsAndTrust.display,
    },
    {
      id: "derived-tracking",
      title: "Tracking & measurement",
      priority: "P1",
      description: spec.measurement.keyMetrics,
    },
  ];
}

export async function POST(req: NextRequest | Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 });

    const body = (await req.json()) as Partial<RequestBody>;
    if (!body.projectId || !body.projectName || !body.productSpec) {
      return NextResponse.json({ error: "Missing projectId, projectName, or productSpec" }, { status: 400 });
    }

    const features = body.mvpFeatures && body.mvpFeatures.length > 0
      ? body.mvpFeatures
      : deriveMinimalFeatures(body.productSpec);

    const prompt = buildScopingPrompt({
      projectName: body.projectName,
      productSpec: body.productSpec,
      mvpFeatures: features,
      selectedProblem: body.selectedProblem,
    });

    let backlog = null as ReturnType<typeof parseBacklogJSON>;

    try {
      const raw = await callGemini(apiKey, prompt, false);
      backlog = parseBacklogJSON(raw, body.projectId);
    } catch (err) {
      console.error("[/api/solution/scoping] first attempt failed:", err);
    }
    if (!backlog) {
      try {
        const raw = await callGemini(apiKey, prompt, true);
        backlog = parseBacklogJSON(raw, body.projectId);
      } catch (err) {
        console.error("[/api/solution/scoping] retry failed:", err);
      }
    }

    if (!backlog) {
      return NextResponse.json(
        { error: "Failed to generate valid backlog", hint: "Try Regenerate in a moment." },
        { status: 500 },
      );
    }

    return NextResponse.json({ backlog });
  } catch (err) {
    console.error("[/api/solution/scoping] unexpected error:", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: "ok", endpoint: "solution-scoping-v1" });
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- scoping/route.test.ts`
Expected: 4 PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/solution/scoping/
git commit -m "feat(solution-scoping): add POST /api/solution/scoping route"
```

---

## Task 4: `POST /api/solution/scoping/refine` route

**Files:**
- Create: `src/app/api/solution/scoping/refine/route.ts`
- Create: `src/app/api/solution/scoping/refine/route.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/app/api/solution/scoping/refine/route.test.ts`:
```ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { POST } from "./route";
import type { BacklogStory, ProductSpec } from "@/types";

const mockSpec: ProductSpec = {
  strategy: { customer: "B2C", problem: "P", businessModel: "A", successMetric: "M" },
  userExperience: { trigger: "T", format: "W", tracking: "I" },
  coreMechanics: { flow: "F", logic: "L", inputs: "I" },
  resultsAndTrust: { display: "D", trustElements: "T", alternatives: "A", cta: "CTA" },
  measurement: { keyMetrics: "K", attribution: "A", roiProof: "R" },
};

const mockStory: BacklogStory = {
  id: "story_1",
  title: "As a user I want X so that Y",
  acceptanceCriteria: [{ id: "ac_1", given: "G", when: "W", then: "T" }],
  priority: "P0",
};

function geminiResp(obj: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }],
    }),
    { status: 200 },
  );
}

function req(body: unknown) {
  return new Request("http://localhost/api/solution/scoping/refine", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/solution/scoping/refine", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-key";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("regenerate-ac returns 1 story with new AC", async () => {
    fetchMock.mockResolvedValueOnce(
      geminiResp({
        title: mockStory.title,
        priority: "P0",
        acceptanceCriteria: [
          { given: "G2", when: "W2", then: "T2" },
          { given: "G3", when: "W3", then: "T3" },
        ],
      }),
    );

    const res = await POST(
      req({
        action: "regenerate-ac",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stories).toHaveLength(1);
    expect(data.stories[0].acceptanceCriteria).toHaveLength(2);
    expect(data.stories[0].id).toBe("story_1");
  });

  it("split returns 2 stories with new IDs", async () => {
    fetchMock.mockResolvedValueOnce(
      geminiResp([
        {
          title: "Story A",
          priority: "P0",
          acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
        },
        {
          title: "Story B",
          priority: "P0",
          acceptanceCriteria: [{ given: "G", when: "W", then: "T" }],
        },
      ]),
    );

    const res = await POST(
      req({
        action: "split",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stories).toHaveLength(2);
    expect(data.stories[0].id).not.toBe("story_1");
  });

  it("refine-title returns story with new title", async () => {
    fetchMock.mockResolvedValueOnce(geminiResp({ title: "Clearer title" }));

    const res = await POST(
      req({
        action: "refine-title",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.stories[0].title).toBe("Clearer title");
  });

  it("returns 400 on unknown action", async () => {
    const res = await POST(
      req({
        action: "something-else",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );
    expect(res.status).toBe(400);
  });

  it("retries once on invalid JSON then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ candidates: [{ content: { parts: [{ text: "garbage" }] } }] }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(geminiResp({ title: "Better" }));

    const res = await POST(
      req({
        action: "refine-title",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 500 when both attempts fail to produce valid JSON", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: "still garbage" }] } }] }),
        { status: 200 },
      ),
    );
    const res = await POST(
      req({
        action: "regenerate-ac",
        projectId: "p1",
        story: mockStory,
        context: { productSpec: mockSpec },
      }),
    );
    expect(res.status).toBe(500);
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `npm test -- refine/route.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement the route**

Create `src/app/api/solution/scoping/refine/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import {
  buildRefinePrompt,
  parseRefinedStoryJSON,
  type RefineAction,
  type RefineContext,
} from "@/lib/scoping-generator";
import type { BacklogStory } from "@/types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";

interface RequestBody {
  action: RefineAction;
  projectId: string;
  story: BacklogStory;
  context: RefineContext;
}

const VALID_ACTIONS: RefineAction[] = ["regenerate-ac", "split", "refine-title"];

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
        temperature: 0.6,
        maxOutputTokens: 1500,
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
    if (!apiKey) return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 });

    const body = (await req.json()) as Partial<RequestBody>;
    if (!body.action || !VALID_ACTIONS.includes(body.action)) {
      return NextResponse.json({ error: "Invalid or missing action" }, { status: 400 });
    }
    if (!body.projectId || !body.story || !body.context) {
      return NextResponse.json({ error: "Missing projectId, story, or context" }, { status: 400 });
    }

    const prompt = buildRefinePrompt(body.story, body.action, body.context);

    let stories = null as ReturnType<typeof parseRefinedStoryJSON>;
    try {
      const raw = await callGemini(apiKey, prompt, false);
      stories = parseRefinedStoryJSON(raw, body.action, body.story);
    } catch (err) {
      console.error("[/api/solution/scoping/refine] first attempt failed:", err);
    }
    if (!stories) {
      try {
        const raw = await callGemini(apiKey, prompt, true);
        stories = parseRefinedStoryJSON(raw, body.action, body.story);
      } catch (err) {
        console.error("[/api/solution/scoping/refine] retry failed:", err);
      }
    }

    if (!stories) {
      return NextResponse.json(
        { error: "Failed to refine story", hint: "Try again in a moment." },
        { status: 500 },
      );
    }

    return NextResponse.json({ stories });
  } catch (err) {
    console.error("[/api/solution/scoping/refine] unexpected:", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- refine/route.test.ts`
Expected: 4 PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/solution/scoping/refine/
git commit -m "feat(solution-scoping): add POST /api/solution/scoping/refine route"
```

---

## Task 5: Extend store with Backlog actions

**Files:**
- Modify: `src/store/project-store.ts`
- Modify: `src/store/project-store.test.ts` (extend test file created in M1 Task 4)

> **Critical:** `splitStory` performs an index-find + slice-before + insert + slice-after. Classic off-by-one territory. `deleteStory` filters in place. `clearBacklog` destructures a specific key to remove without touching siblings (`brief`, `productSpec`, etc.). All of these need unit tests before the wizard can rely on them.

- [ ] **Step 1: Write the failing tests**

Append to `src/store/project-store.test.ts`:
```ts
import type { Backlog, BacklogStory } from "@/types";

function makeStory(id: string, title: string, priority: BacklogStory["priority"] = "P0"): BacklogStory {
  return {
    id,
    title,
    priority,
    acceptanceCriteria: [{ id: `ac_${id}`, given: "G", when: "W", then: "T" }],
  };
}

function makeBacklog(stories: BacklogStory[]): Backlog {
  return {
    id: "bkl_1",
    projectId: "proj_1",
    generatedAt: new Date().toISOString(),
    stories,
  };
}

describe("project-store — backlog actions", () => {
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

  it("setBacklog stores the backlog on the current project", () => {
    const id = useProjectStore.getState().createProject("T");
    const bk = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B")]);
    useProjectStore.getState().setBacklog(bk);
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj?.backlog?.stories).toHaveLength(2);
  });

  it("setBacklog is a no-op when no current project", () => {
    useProjectStore.getState().setBacklog(makeBacklog([]));
    expect(useProjectStore.getState().projects).toHaveLength(0);
  });

  it("updateStory applies the patch and leaves other stories untouched", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(makeBacklog([
      makeStory("s1", "A"),
      makeStory("s2", "B"),
    ]));
    useProjectStore.getState().updateStory("s2", { title: "B-updated", priority: "P1" });
    const stories = useProjectStore.getState().getBacklog()?.stories;
    expect(stories?.[0].title).toBe("A");
    expect(stories?.[1].title).toBe("B-updated");
    expect(stories?.[1].priority).toBe("P1");
  });

  it("updateStory with unknown id is a no-op", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
    useProjectStore.getState().updateStory("nonexistent", { title: "X" });
    const stories = useProjectStore.getState().getBacklog()?.stories;
    expect(stories?.[0].title).toBe("A");
  });

  describe("splitStory (critical — off-by-one risk)", () => {
    it("splits the FIRST story and preserves order of others", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(makeBacklog([
        makeStory("s1", "A"),
        makeStory("s2", "B"),
        makeStory("s3", "C"),
      ]));
      useProjectStore.getState().splitStory("s1", [makeStory("s1a", "A1"), makeStory("s1b", "A2")]);
      const titles = useProjectStore.getState().getBacklog()?.stories.map((s) => s.title);
      expect(titles).toEqual(["A1", "A2", "B", "C"]);
    });

    it("splits the LAST story correctly", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(makeBacklog([
        makeStory("s1", "A"),
        makeStory("s2", "B"),
        makeStory("s3", "C"),
      ]));
      useProjectStore.getState().splitStory("s3", [makeStory("s3a", "C1"), makeStory("s3b", "C2")]);
      const titles = useProjectStore.getState().getBacklog()?.stories.map((s) => s.title);
      expect(titles).toEqual(["A", "B", "C1", "C2"]);
    });

    it("splits a MIDDLE story preserving before + after", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(makeBacklog([
        makeStory("s1", "A"),
        makeStory("s2", "B"),
        makeStory("s3", "C"),
      ]));
      useProjectStore.getState().splitStory("s2", [makeStory("s2a", "B1"), makeStory("s2b", "B2")]);
      const titles = useProjectStore.getState().getBacklog()?.stories.map((s) => s.title);
      expect(titles).toEqual(["A", "B1", "B2", "C"]);
    });

    it("is a no-op for unknown story id", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
      useProjectStore.getState().splitStory("nonexistent", [makeStory("x", "X")]);
      const titles = useProjectStore.getState().getBacklog()?.stories.map((s) => s.title);
      expect(titles).toEqual(["A"]);
    });

    it("accepts 3+ new stories (spec has 2 as default but the store stays generic)", () => {
      useProjectStore.getState().createProject("T");
      useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
      useProjectStore.getState().splitStory("s1", [
        makeStory("a", "X"),
        makeStory("b", "Y"),
        makeStory("c", "Z"),
      ]);
      const titles = useProjectStore.getState().getBacklog()?.stories.map((s) => s.title);
      expect(titles).toEqual(["X", "Y", "Z"]);
    });
  });

  it("deleteStory removes exactly one story", () => {
    useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(makeBacklog([
      makeStory("s1", "A"),
      makeStory("s2", "B"),
      makeStory("s3", "C"),
    ]));
    useProjectStore.getState().deleteStory("s2");
    const titles = useProjectStore.getState().getBacklog()?.stories.map((s) => s.title);
    expect(titles).toEqual(["A", "C"]);
  });

  it("clearBacklog removes the key entirely (not sets to undefined)", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
    useProjectStore.getState().clearBacklog();
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect("backlog" in (proj as object)).toBe(false);
  });

  it("clearBacklog does NOT affect brief or other fields", () => {
    const id = useProjectStore.getState().createProject("T");
    useProjectStore.getState().setBrief({
      id: "brief_1",
      projectId: id,
      generatedAt: new Date().toISOString(),
      executiveSummary: "S",
      personas: [],
      problemEvidence: { problem: "P", intensity: 8, mentions: 42, sources: 7 },
      solutionOverview: "O",
      mvpFeatures: [],
      userFlows: [],
      techStack: { frontend: "", backend: "", database: "", hosting: "", thirdPartyApis: [], reasoning: "" },
      markdown: "",
    });
    useProjectStore.getState().setBacklog(makeBacklog([makeStory("s1", "A")]));
    useProjectStore.getState().clearBacklog();
    const proj = useProjectStore.getState().projects.find((p) => p.id === id);
    expect(proj?.brief).toBeDefined();
  });
});
```

- [ ] **Step 2: Run tests — expect failure**

Run: `npm test -- project-store.test.ts`
Expected: new tests FAIL because `setBacklog`/`updateStory`/`splitStory`/`deleteStory`/`clearBacklog` don't exist yet.

- [ ] **Step 3: Add actions to the `ProjectState` interface**

After the Brief actions block added in M1:

```ts
  // Backlog Actions
  setBacklog: (backlog: import("@/types").Backlog) => void;
  getBacklog: () => import("@/types").Backlog | undefined;
  updateStory: (storyId: string, patch: Partial<import("@/types").BacklogStory>) => void;
  splitStory: (storyId: string, newStories: import("@/types").BacklogStory[]) => void;
  deleteStory: (storyId: string) => void;
  clearBacklog: () => void;
```

- [ ] **Step 4: Implement the actions inside `create()`**

After the Brief actions from M1:

```ts
      setBacklog: (backlog) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) =>
            p.id === currentProjectId
              ? { ...p, backlog, updatedAt: new Date() }
              : p,
          ),
        }));
      },

      getBacklog: () => get().getCurrentProject()?.backlog,

      updateStory: (storyId, patch) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId || !p.backlog) return p;
            return {
              ...p,
              backlog: {
                ...p.backlog,
                stories: p.backlog.stories.map((s) =>
                  s.id === storyId ? { ...s, ...patch } : s,
                ),
              },
              updatedAt: new Date(),
            };
          }),
        }));
      },

      splitStory: (storyId, newStories) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId || !p.backlog) return p;
            const idx = p.backlog.stories.findIndex((s) => s.id === storyId);
            if (idx < 0) return p;
            const before = p.backlog.stories.slice(0, idx);
            const after = p.backlog.stories.slice(idx + 1);
            return {
              ...p,
              backlog: {
                ...p.backlog,
                stories: [...before, ...newStories, ...after],
              },
              updatedAt: new Date(),
            };
          }),
        }));
      },

      deleteStory: (storyId) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId || !p.backlog) return p;
            return {
              ...p,
              backlog: {
                ...p.backlog,
                stories: p.backlog.stories.filter((s) => s.id !== storyId),
              },
              updatedAt: new Date(),
            };
          }),
        }));
      },

      clearBacklog: () => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            const { backlog, ...rest } = p;
            void backlog;
            return { ...rest, updatedAt: new Date() };
          }),
        }));
      },
```

- [ ] **Step 5: Run tests + TS check**

Run: `npm test -- project-store.test.ts`
Expected: 11 new backlog-action tests PASS (plus the M1 tests still pass).
Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/store/project-store.ts src/store/project-store.test.ts
git commit -m "feat(solution-scoping): add backlog + story mutation actions with unit tests"
```

---

## Task 6: Add `exportBacklogAsMarkdown` helper

**Files:**
- Modify: `src/lib/export.ts`
- Create: `src/lib/export.test.ts` (new — first test file for this module)

- [ ] **Step 1: Write the failing test**

Create `src/lib/export.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { backlogToMarkdown } from "./export";
import type { Backlog } from "@/types";

const backlog: Backlog = {
  id: "bk1",
  projectId: "p1",
  generatedAt: "2026-04-24T10:00:00.000Z",
  stories: [
    {
      id: "s1",
      title: "As a user, I want X, so that Y",
      priority: "P0",
      acceptanceCriteria: [
        { id: "ac1", given: "G", when: "W", then: "T" },
      ],
    },
    {
      id: "s2",
      title: "As a user, I want B, so that Z",
      priority: "P1",
      acceptanceCriteria: [],
    },
    {
      id: "s3",
      title: "As a user, I want C, so that A",
      priority: "P0",
      acceptanceCriteria: [],
    },
  ],
};

describe("backlogToMarkdown", () => {
  it("groups stories by priority (P0 first, then P1, P2)", () => {
    const md = backlogToMarkdown(backlog, "Project X");
    const p0Idx = md.indexOf("## P0");
    const p1Idx = md.indexOf("## P1");
    expect(p0Idx).toBeGreaterThan(-1);
    expect(p1Idx).toBeGreaterThan(p0Idx);
  });

  it("uses checkbox syntax for stories and AC", () => {
    const md = backlogToMarkdown(backlog, "Project X");
    expect(md).toContain("- [ ] **As a user, I want X, so that Y**");
    expect(md).toContain("- [ ] **Given** G, **when** W, **then** T");
  });

  it("includes project name in title", () => {
    const md = backlogToMarkdown(backlog, "Project X");
    expect(md).toContain("# Project X — Product Backlog");
  });

  it("omits a priority section with 0 stories", () => {
    const md = backlogToMarkdown(backlog, "Project X");
    expect(md).not.toContain("## P2");
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `npm test -- export.test.ts`
Expected: FAIL (import error).

- [ ] **Step 3: Add `backlogToMarkdown` to `src/lib/export.ts`**

At the end of `src/lib/export.ts`, append:

```ts
import type { Backlog } from "@/types";

const PRIORITY_LABELS: Record<"P0" | "P1" | "P2", string> = {
  P0: "P0 — Critical",
  P1: "P1 — Important",
  P2: "P2 — Nice to have",
};

export function backlogToMarkdown(backlog: Backlog, projectName: string): string {
  const lines: string[] = [];
  lines.push(`# ${projectName} — Product Backlog`);
  lines.push("");
  lines.push(`_Generated on ${new Date(backlog.generatedAt).toLocaleString()}_`);
  lines.push("");
  lines.push("---");
  lines.push("");

  for (const level of ["P0", "P1", "P2"] as const) {
    const stories = backlog.stories.filter((s) => s.priority === level);
    if (stories.length === 0) continue;
    lines.push(`## ${PRIORITY_LABELS[level]}`);
    lines.push("");
    for (const s of stories) {
      lines.push(`- [ ] **${s.title}**${s.estimate ? ` _(${s.estimate})_` : ""}`);
      if (s.description) lines.push(`  - _${s.description}_`);
      for (const ac of s.acceptanceCriteria) {
        lines.push(`  - [ ] **Given** ${ac.given}, **when** ${ac.when}, **then** ${ac.then}`);
      }
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("_Generated by Iceberg — Problem Discovery Platform_");
  return lines.join("\n");
}

export function exportBacklogAsMarkdown(backlog: Backlog, projectName: string) {
  const md = backlogToMarkdown(backlog, projectName);
  const filename = `${projectName.replace(/\s+/g, "-").toLowerCase()}-backlog.md`;
  downloadFile(md, filename, "text/markdown");
}
```

- [ ] **Step 4: Run tests + commit**

Run: `npm test -- export.test.ts`
Expected: 4 PASS.

```bash
git add src/lib/export.ts src/lib/export.test.ts
git commit -m "feat(solution-scoping): add backlogToMarkdown + exportBacklogAsMarkdown"
```

---

## Task 7: Create `<ScopingWizard>` component (wizard mode + table mode)

**Files:**
- Create: `src/components/chat/scoping-wizard.tsx`

One file, two internal views (wizard and table), toggled by local state.

- [ ] **Step 1: Create the component**

Create `src/components/chat/scoping-wizard.tsx`:
```tsx
"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { exportBacklogAsMarkdown } from "@/lib/export";
import type { AcceptanceCriterion, Backlog, BacklogStory } from "@/types";

type RefineAction = "regenerate-ac" | "split";

interface ScopingWizardProps {
  backlog: Backlog;
  projectName: string;
  projectId: string;
  onUpdateStory: (storyId: string, patch: Partial<BacklogStory>) => void;
  onSplitStory: (storyId: string, newStories: BacklogStory[]) => void;
  onDeleteStory: (storyId: string) => void;
  onRegenerateBacklog: () => void;
  productSpecForRefine: unknown;
  isRegenerating?: boolean;
}

const PRIORITIES: Array<BacklogStory["priority"]> = ["P0", "P1", "P2"];
const ESTIMATES: Array<NonNullable<BacklogStory["estimate"]>> = ["XS", "S", "M", "L", "XL"];

function acId(): string {
  return `ac_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function ScopingWizard({
  backlog,
  projectName,
  projectId,
  onUpdateStory,
  onSplitStory,
  onDeleteStory,
  onRegenerateBacklog,
  productSpecForRefine,
  isRegenerating,
}: ScopingWizardProps) {
  const [mode, setMode] = useState<"wizard" | "table">("wizard");
  const [index, setIndex] = useState(0);
  const [refineBusy, setRefineBusy] = useState<RefineAction | null>(null);
  const [refineError, setRefineError] = useState<string | null>(null);
  const [regenConfirm, setRegenConfirm] = useState(false);

  const safeIndex = Math.min(index, Math.max(0, backlog.stories.length - 1));
  const current = backlog.stories[safeIndex];

  const callRefine = async (action: RefineAction) => {
    if (!current) return;
    setRefineBusy(action);
    setRefineError(null);
    try {
      const res = await fetch("/api/solution/scoping/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          projectId,
          story: current,
          context: {
            productSpec: productSpecForRefine,
            otherStoryTitles: backlog.stories.filter((s) => s.id !== current.id).map((s) => s.title),
          },
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Refine failed");
      }
      const data = (await res.json()) as { stories: BacklogStory[] };
      if (action === "regenerate-ac") {
        onUpdateStory(current.id, { acceptanceCriteria: data.stories[0].acceptanceCriteria });
      } else if (action === "split") {
        onSplitStory(current.id, data.stories);
        setIndex(safeIndex);
      }
    } catch (err) {
      setRefineError((err as Error).message);
    } finally {
      setRefineBusy(null);
    }
  };

  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const handleDelete = () => {
    if (!current) return;
    setDeleteConfirm(true);
  };

  const confirmDelete = () => {
    if (!current) return;
    setDeleteConfirm(false);
    onDeleteStory(current.id);
    setIndex(Math.max(0, safeIndex - 1));
  };

  const handleAddAC = () => {
    if (!current) return;
    const newAC: AcceptanceCriterion = { id: acId(), given: "", when: "", then: "" };
    onUpdateStory(current.id, {
      acceptanceCriteria: [...current.acceptanceCriteria, newAC],
    });
  };

  const handleRemoveAC = (acIdToRemove: string) => {
    if (!current) return;
    onUpdateStory(current.id, {
      acceptanceCriteria: current.acceptanceCriteria.filter((ac) => ac.id !== acIdToRemove),
    });
  };

  const handleUpdateAC = (acIdToEdit: string, field: keyof AcceptanceCriterion, value: string) => {
    if (!current) return;
    onUpdateStory(current.id, {
      acceptanceCriteria: current.acceptanceCriteria.map((ac) =>
        ac.id === acIdToEdit ? { ...ac, [field]: value } : ac,
      ),
    });
  };

  if (backlog.stories.length === 0) {
    return (
      <div className="bg-surface border border-line rounded-2xl p-6 text-center">
        <p className="text-fg-muted">No stories in the backlog. Click Regenerate to try again.</p>
        <button onClick={() => setRegenConfirm(true)} className="mt-3 px-4 py-2 rounded-lg bg-fg text-bg text-sm font-medium">
          Regenerate
        </button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface border border-line rounded-2xl overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="p-4 bg-primary-muted/30 border-b border-line flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icons.zap className="w-5 h-5 text-primary" />
          <div>
            <div className="font-semibold text-fg">Scoping — {backlog.stories.length} stories</div>
            <div className="text-xs text-fg-muted">Generated {new Date(backlog.generatedAt).toLocaleString()}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-bg-secondary rounded-lg p-0.5 text-xs">
            <button
              onClick={() => setMode("wizard")}
              className={cn("px-2 py-1 rounded", mode === "wizard" ? "bg-surface shadow-sm text-fg" : "text-fg-muted")}
            >
              Wizard
            </button>
            <button
              onClick={() => setMode("table")}
              className={cn("px-2 py-1 rounded", mode === "table" ? "bg-surface shadow-sm text-fg" : "text-fg-muted")}
            >
              Table
            </button>
          </div>
          <button
            onClick={() => exportBacklogAsMarkdown(backlog, projectName)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-bg-secondary hover:bg-primary-muted text-fg-secondary transition-colors"
          >
            ⬇ Export .md
          </button>
          <button
            onClick={() => setRegenConfirm(true)}
            disabled={isRegenerating}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-fg-secondary hover:bg-bg-secondary disabled:opacity-60 flex items-center gap-1"
          >
            {isRegenerating ? <Icons.loading className="w-3 h-3 animate-spin" /> : <Icons.refresh className="w-3 h-3" />}
            Regenerate
          </button>
        </div>
      </div>

      {/* Error banner */}
      {refineError && (
        <div className="px-4 py-2 bg-error-muted border-b border-error/30 text-error text-sm">
          {refineError}
        </div>
      )}

      {/* Body */}
      <div className="p-5">
        {mode === "wizard" && current && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-fg-muted">Story {safeIndex + 1} of {backlog.stories.length}</span>
              <div className="flex items-center gap-2">
                <select
                  value={current.priority}
                  onChange={(e) => onUpdateStory(current.id, { priority: e.target.value as BacklogStory["priority"] })}
                  className="text-xs border border-line rounded-lg px-2 py-1 bg-bg"
                >
                  {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
                <select
                  value={current.estimate ?? ""}
                  onChange={(e) => onUpdateStory(current.id, { estimate: (e.target.value || undefined) as BacklogStory["estimate"] })}
                  className="text-xs border border-line rounded-lg px-2 py-1 bg-bg"
                >
                  <option value="">—</option>
                  {ESTIMATES.map((e) => <option key={e} value={e}>{e}</option>)}
                </select>
              </div>
            </div>

            <label className="block text-xs font-medium text-fg-muted mb-1">Title</label>
            <textarea
              value={current.title}
              onChange={(e) => onUpdateStory(current.id, { title: e.target.value })}
              rows={2}
              className="w-full px-3 py-2 border border-line rounded-lg bg-bg text-fg text-sm font-medium mb-3"
            />

            <label className="block text-xs font-medium text-fg-muted mb-1">Description (optional)</label>
            <textarea
              value={current.description ?? ""}
              onChange={(e) => onUpdateStory(current.id, { description: e.target.value || undefined })}
              rows={2}
              className="w-full px-3 py-2 border border-line rounded-lg bg-bg text-fg-secondary text-sm mb-4"
              placeholder="Additional context for this story"
            />

            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-fg">Acceptance Criteria ({current.acceptanceCriteria.length})</h4>
              <button onClick={handleAddAC} className="text-xs text-primary hover:underline">+ Add AC</button>
            </div>

            <div className="space-y-2 mb-4">
              {current.acceptanceCriteria.map((ac) => (
                <div key={ac.id} className="grid grid-cols-[auto_1fr_auto] gap-2 items-start bg-bg-secondary/50 border border-line rounded-lg p-2">
                  <div className="text-xs font-medium text-fg-muted w-14 pt-1.5">Given</div>
                  <input
                    value={ac.given}
                    onChange={(e) => handleUpdateAC(ac.id, "given", e.target.value)}
                    className="px-2 py-1 text-sm bg-bg border border-line rounded col-span-2"
                  />
                  <div className="text-xs font-medium text-fg-muted w-14 pt-1.5">When</div>
                  <input
                    value={ac.when}
                    onChange={(e) => handleUpdateAC(ac.id, "when", e.target.value)}
                    className="px-2 py-1 text-sm bg-bg border border-line rounded col-span-2"
                  />
                  <div className="text-xs font-medium text-fg-muted w-14 pt-1.5">Then</div>
                  <input
                    value={ac.then}
                    onChange={(e) => handleUpdateAC(ac.id, "then", e.target.value)}
                    className="px-2 py-1 text-sm bg-bg border border-line rounded"
                  />
                  <button
                    onClick={() => handleRemoveAC(ac.id)}
                    className="text-xs text-fg-muted hover:text-error p-1 self-start"
                    title="Remove AC"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-line">
              <button
                onClick={() => setIndex(Math.max(0, safeIndex - 1))}
                disabled={safeIndex === 0}
                className="px-3 py-1.5 rounded-lg text-sm font-medium text-fg-secondary hover:bg-bg-secondary disabled:opacity-40"
              >
                ◀ Previous
              </button>
              <div className="flex-1 flex items-center gap-2">
                <button
                  onClick={() => callRefine("regenerate-ac")}
                  disabled={refineBusy !== null}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-primary-muted text-primary hover:bg-primary-muted/80 disabled:opacity-60 flex items-center gap-1"
                >
                  {refineBusy === "regenerate-ac" ? <Icons.loading className="w-3 h-3 animate-spin" /> : "🔄"} Regen AC
                </button>
                <button
                  onClick={() => callRefine("split")}
                  disabled={refineBusy !== null}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-bg-secondary text-fg-secondary hover:bg-primary-muted disabled:opacity-60 flex items-center gap-1"
                >
                  {refineBusy === "split" ? <Icons.loading className="w-3 h-3 animate-spin" /> : "✂"} Split
                </button>
                <button
                  onClick={handleDelete}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-error hover:bg-error-muted"
                >
                  🗑 Delete
                </button>
              </div>
              <button
                onClick={() => setIndex(Math.min(backlog.stories.length - 1, safeIndex + 1))}
                disabled={safeIndex >= backlog.stories.length - 1}
                className="px-3 py-1.5 rounded-lg text-sm font-medium text-fg-secondary hover:bg-bg-secondary disabled:opacity-40"
              >
                Next ▶
              </button>
            </div>
          </div>
        )}

        {mode === "table" && (
          <TableMode
            backlog={backlog}
            onUpdateStory={onUpdateStory}
            onDeleteStory={onDeleteStory}
            onJumpToWizard={(storyIdx) => {
              setIndex(storyIdx);
              setMode("wizard");
            }}
          />
        )}
      </div>

      {/* Confirmation modals */}
      <AnimatePresence>
        {regenConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm" onClick={() => setRegenConfirm(false)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface border border-line rounded-2xl p-6 max-w-sm shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-semibold text-fg mb-2">Regenerate backlog?</h3>
              <p className="text-sm text-fg-muted mb-4">
                This replaces the entire backlog with a fresh generation. Story edits cannot be recovered.
              </p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setRegenConfirm(false)} className="px-4 py-2 rounded-lg text-sm text-fg-secondary hover:bg-bg-secondary">Cancel</button>
                <button
                  onClick={() => {
                    setRegenConfirm(false);
                    onRegenerateBacklog();
                  }}
                  className="px-4 py-2 rounded-lg text-sm bg-fg text-bg hover:bg-fg/90"
                >
                  Regenerate
                </button>
              </div>
            </motion.div>
          </div>
        )}
        {deleteConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-fg/10 backdrop-blur-sm" onClick={() => setDeleteConfirm(false)}>
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface border border-line rounded-2xl p-6 max-w-sm shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-semibold text-fg mb-2">Delete this story?</h3>
              <p className="text-sm text-fg-muted mb-4">
                This cannot be undone. Other stories are unaffected.
              </p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setDeleteConfirm(false)} className="px-4 py-2 rounded-lg text-sm text-fg-secondary hover:bg-bg-secondary">Cancel</button>
                <button
                  onClick={confirmDelete}
                  className="px-4 py-2 rounded-lg text-sm bg-error text-bg hover:bg-error/90"
                >
                  Delete
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function TableMode({
  backlog,
  onUpdateStory,
  onDeleteStory,
  onJumpToWizard,
}: {
  backlog: Backlog;
  onUpdateStory: (id: string, patch: Partial<BacklogStory>) => void;
  onDeleteStory: (id: string) => void;
  onJumpToWizard: (idx: number) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-fg-muted border-b border-line">
            <th className="text-left py-2 pr-3">#</th>
            <th className="text-left py-2 pr-3 w-20">Priority</th>
            <th className="text-left py-2 pr-3">Title</th>
            <th className="text-left py-2 pr-3 w-12">AC</th>
            <th className="text-left py-2 pr-3 w-12">Est</th>
            <th className="py-2"></th>
          </tr>
        </thead>
        <tbody>
          {backlog.stories.map((s, i) => (
            <tr key={s.id} className="border-b border-line/50 hover:bg-bg-secondary/50">
              <td className="py-2 pr-3 text-fg-muted font-mono">{i + 1}</td>
              <td className="py-2 pr-3">
                <select
                  value={s.priority}
                  onChange={(e) => onUpdateStory(s.id, { priority: e.target.value as BacklogStory["priority"] })}
                  className="text-xs border border-line rounded px-1 py-0.5 bg-bg"
                >
                  <option value="P0">P0</option>
                  <option value="P1">P1</option>
                  <option value="P2">P2</option>
                </select>
              </td>
              <td className="py-2 pr-3">
                <button onClick={() => onJumpToWizard(i)} className="text-left text-fg hover:text-primary underline-offset-2 hover:underline">
                  {s.title}
                </button>
              </td>
              <td className="py-2 pr-3 text-fg-muted text-xs">{s.acceptanceCriteria.length}</td>
              <td className="py-2 pr-3 text-fg-muted text-xs">{s.estimate ?? "—"}</td>
              <td className="py-2">
                <button onClick={() => onDeleteStory(s.id)} className="text-fg-muted hover:text-error text-xs">🗑</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Export from chat index**

Open `src/components/chat/index.ts`. Append:

```ts
export { ScopingWizard } from "./scoping-wizard";
```

- [ ] **Step 3: Write component tests for critical user flows**

Create `src/components/chat/scoping-wizard.test.tsx`:
```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ScopingWizard } from "./scoping-wizard";
import type { Backlog, BacklogStory } from "@/types";

function makeStory(id: string, title: string): BacklogStory {
  return {
    id,
    title,
    priority: "P0",
    acceptanceCriteria: [{ id: `ac_${id}`, given: "G", when: "W", then: "T" }],
  };
}

function makeBacklog(stories: BacklogStory[]): Backlog {
  return {
    id: "bkl_1",
    projectId: "proj_1",
    generatedAt: new Date().toISOString(),
    stories,
  };
}

const baseProps = {
  projectName: "Test",
  projectId: "proj_1",
  productSpecForRefine: {},
  onUpdateStory: vi.fn(),
  onSplitStory: vi.fn(),
  onDeleteStory: vi.fn(),
  onRegenerateBacklog: vi.fn(),
};

describe("<ScopingWizard>", () => {
  beforeEach(() => {
    Object.values(baseProps)
      .filter((v): v is ReturnType<typeof vi.fn> => typeof v === "function" && "mockClear" in v)
      .forEach((m) => m.mockClear());
  });

  it("renders the first story by default", () => {
    const backlog = makeBacklog([makeStory("s1", "Story A"), makeStory("s2", "Story B")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    expect(screen.getByText(/Story 1 of 2/)).toBeInTheDocument();
    expect(screen.getByDisplayValue("Story A")).toBeInTheDocument();
  });

  it("Next/Previous navigation clamps to valid range (bounds)", () => {
    const backlog = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);

    fireEvent.click(screen.getByText(/◀ Previous/));
    expect(screen.getByText(/Story 1 of 2/)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Next ▶/));
    expect(screen.getByText(/Story 2 of 2/)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Next ▶/));
    expect(screen.getByText(/Story 2 of 2/)).toBeInTheDocument();
  });

  it("editing the title triggers onUpdateStory with the patch", () => {
    const backlog = makeBacklog([makeStory("s1", "Original")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    const textarea = screen.getByDisplayValue("Original");
    fireEvent.change(textarea, { target: { value: "Rewritten title" } });
    expect(baseProps.onUpdateStory).toHaveBeenCalledWith("s1", { title: "Rewritten title" });
  });

  it("changing priority select calls onUpdateStory with the new priority", () => {
    const backlog = makeBacklog([makeStory("s1", "A")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    const priority = screen.getAllByDisplayValue("P0")[0];
    fireEvent.change(priority, { target: { value: "P1" } });
    expect(baseProps.onUpdateStory).toHaveBeenCalledWith("s1", { priority: "P1" });
  });

  it("Delete opens a modal and only calls onDeleteStory on confirm", async () => {
    const backlog = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);

    fireEvent.click(screen.getByText(/🗑 Delete/));
    expect(screen.getByText(/Delete this story\?/)).toBeInTheDocument();
    expect(baseProps.onDeleteStory).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(baseProps.onDeleteStory).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(/🗑 Delete/));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(baseProps.onDeleteStory).toHaveBeenCalledWith("s1");
  });

  it("shows empty-state when backlog has no stories", () => {
    const backlog = makeBacklog([]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    expect(screen.getByText(/No stories in the backlog/i)).toBeInTheDocument();
  });

  it("safeIndex clamps when stories array shrinks (re-render)", () => {
    const backlog = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B"), makeStory("s3", "C")]);
    const { rerender } = render(<ScopingWizard backlog={backlog} {...baseProps} />);
    fireEvent.click(screen.getByText(/Next ▶/));
    fireEvent.click(screen.getByText(/Next ▶/));
    expect(screen.getByText(/Story 3 of 3/)).toBeInTheDocument();
    // Shrink to 1 story, re-render
    const shrunk = makeBacklog([makeStory("s1", "A")]);
    rerender(<ScopingWizard backlog={shrunk} {...baseProps} />);
    expect(screen.getByText(/Story 1 of 1/)).toBeInTheDocument();
  });

  it("Table mode toggle shows all stories as rows", () => {
    const backlog = makeBacklog([makeStory("s1", "A"), makeStory("s2", "B"), makeStory("s3", "C")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    fireEvent.click(screen.getByText("Table"));
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
    expect(screen.getByText("C")).toBeInTheDocument();
  });

  it("Regenerate button opens confirm modal, calls onRegenerateBacklog only on confirm", () => {
    const backlog = makeBacklog([makeStory("s1", "A")]);
    render(<ScopingWizard backlog={backlog} {...baseProps} />);
    fireEvent.click(screen.getByText(/Regenerate/));
    expect(screen.getByText(/Regenerate backlog\?/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(baseProps.onRegenerateBacklog).toHaveBeenCalled();
  });
});
```

- [ ] **Step 4: Run tests + TS check**

Run: `npm test -- scoping-wizard.test.tsx`
Expected: 9 tests PASS.
Run: `npx tsc --noEmit` → no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/chat/scoping-wizard.tsx src/components/chat/scoping-wizard.test.tsx src/components/chat/index.ts
git commit -m "feat(solution-scoping): add ScopingWizard component with modal-based delete + component tests"
```

---

## Task 8: Wire Scoping into `ChatPanel` and enable the `SolutionFinale` CTA

**Files:**
- Modify: `src/components/chat/chat-panel.tsx`
- Modify: `src/components/chat/solution-finale.tsx` (remove the disabled state)

- [ ] **Step 1: Enable the Scoping CTA in `SolutionFinale`**

In `src/components/chat/solution-finale.tsx`, find the second button (the scoping one — currently `disabled`) and replace it with an active version that matches the brief button's style:

```tsx
        {!hasBacklog && (
          <button
            onClick={onGenerateBacklog}
            disabled={isGenerating !== null}
            className={cn(
              "group text-left bg-bg-secondary hover:bg-primary-muted disabled:opacity-60 disabled:cursor-not-allowed border border-line rounded-xl p-4 transition-all",
              "flex flex-col gap-2",
            )}
          >
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <Icons.zap className="w-4 h-4 text-primary" />
              </div>
              <span className="font-medium text-fg">Enter Scoping Mode</span>
              {isGenerating === "backlog" && <Icons.loading className="w-4 h-4 animate-spin text-primary ml-auto" />}
            </div>
            <p className="text-sm text-fg-muted">
              Decompose MVP features into user stories with Given/When/Then acceptance.
            </p>
            <span className="text-xs text-fg-muted mt-1">~45 seconds</span>
          </button>
        )}
```

- [ ] **Step 2: Add scoping handler + state to `ChatPanel`**

In `src/components/chat/chat-panel.tsx`, alongside the brief state from M1, add:

```tsx
  const {
    setBacklog,
    getBacklog,
    updateStory,
    splitStory,
    deleteStory,
    clearBacklog,
  } = useProjectStore();
  const backlog = getBacklog();
  const [backlogError, setBacklogError] = useState<string | null>(null);

  const handleGenerateBacklog = async () => {
    const project = getCurrentProject();
    if (!project || !project.productSpec) return;
    setIsGenerating("backlog");
    setBacklogError(null);
    try {
      const res = await fetch("/api/solution/scoping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: project.id,
          projectName: project.name,
          productSpec: project.productSpec,
          mvpFeatures: project.brief?.mvpFeatures,
          selectedProblem: useProjectStore.getState().getSelectedProblem() || undefined,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || "Scoping generation failed");
      }
      const data = (await res.json()) as { backlog: import("@/types").Backlog };
      setBacklog(data.backlog);
    } catch (err) {
      setBacklogError((err as Error).message);
    } finally {
      setIsGenerating(null);
    }
  };

  const handleRegenerateBacklog = async () => {
    clearBacklog();
    await handleGenerateBacklog();
  };
```

- [ ] **Step 3: Render `ScopingWizard` in the solution phase block**

In the same solution finalization block (created in M1 Task 7 Step 3), update the JSX to pass scoping props to `SolutionFinale` and render `ScopingWizard` when the backlog exists:

```tsx
  {showSolutionFinale && (
    <div className="p-6">
      <div className="max-w-3xl mx-auto space-y-4">
        <SolutionFinale
          hasBrief={!!brief}
          hasBacklog={!!backlog}
          isGenerating={isGenerating}
          onGenerateBrief={handleGenerateBrief}
          onGenerateBacklog={handleGenerateBacklog}
          briefGeneratedAt={brief?.generatedAt}
          backlogGeneratedAt={backlog?.generatedAt}
        />
        {briefError && (
          <div className="p-3 bg-error-muted border border-error/30 text-error rounded-xl text-sm">{briefError}</div>
        )}
        {backlogError && (
          <div className="p-3 bg-error-muted border border-error/30 text-error rounded-xl text-sm">{backlogError}</div>
        )}
        {brief && project && (
          <BriefPreview
            brief={brief}
            projectName={project.name}
            onRegenerate={handleRegenerateBrief}
            isRegenerating={isGenerating === "brief"}
          />
        )}
        {backlog && project && (
          <ScopingWizard
            backlog={backlog}
            projectName={project.name}
            projectId={project.id}
            onUpdateStory={updateStory}
            onSplitStory={splitStory}
            onDeleteStory={deleteStory}
            onRegenerateBacklog={handleRegenerateBacklog}
            productSpecForRefine={project.productSpec}
            isRegenerating={isGenerating === "backlog"}
          />
        )}
      </div>
    </div>
  )}
```

(Also ensure `ScopingWizard` is imported alongside `BriefPreview` and `SolutionFinale`.)

- [ ] **Step 4: TS check + manual smoke**

Run: `npx tsc --noEmit`
Expected: no errors.

Start `npm run dev`. Open a project with `solutionState.isComplete === true` and (ideally) a brief already generated from M1. Click **Enter Scoping Mode**. Within ~15-30s the backlog should render; click through 2-3 stories in the wizard, test the Regen AC and Split buttons, switch to Table mode, click Export `.md`, verify the downloaded file is grouped by priority.

- [ ] **Step 5: Commit**

```bash
git add src/components/chat/chat-panel.tsx src/components/chat/solution-finale.tsx
git commit -m "feat(solution-scoping): integrate ScopingWizard + activate Scoping CTA in SolutionFinale"
```

---

## Task 9: M2 status document

**Files:**
- Create: `docs/solution-finalization/milestone-2-done.md`

- [ ] **Step 1: Write the status doc**

```markdown
# Solution Finalization — Milestone 2 Status

## Shipped in M2

- Types: `AcceptanceCriterion`, `BacklogStory`, `Backlog`; `Project.backlog?: Backlog`.
- `src/lib/scoping-generator.ts` with `buildScopingPrompt`, `buildRefinePrompt`, `parseBacklogJSON`, `parseRefinedStoryJSON`.
- New routes: `POST /api/solution/scoping` (draft) and `POST /api/solution/scoping/refine` (regenerate-ac / split / refine-title).
- Store actions: `setBacklog`, `getBacklog`, `updateStory`, `splitStory`, `deleteStory`, `clearBacklog`.
- `src/lib/export.ts` extended with `backlogToMarkdown` + `exportBacklogAsMarkdown`.
- `<ScopingWizard>` component with wizard + table modes, inline AC editing, Regen AC / Split / Delete, markdown export.
- `SolutionFinale` Scoping CTA activated; layout adapts when one artifact is already generated.

## Known limits — addressed in M3

- **No PDF export for the brief yet.** Added in M3 via existing print-dialog pattern.
- **Error/loading states are minimal.** Polished in M3.

## How to verify

1. `npm test` → all tests pass (≥ 28 tests total across M1 + M2).
2. `npx tsc --noEmit` → no errors.
3. `npm run dev`, open a solution-complete project, click "Enter Scoping Mode" → backlog renders; test wizard navigation, regen AC, split, delete, markdown export.
```

- [ ] **Step 2: Commit**

```bash
git add docs/solution-finalization/milestone-2-done.md
git commit -m "docs(solution-scoping): M2 status doc"
```

---

## Final Verification (M2)

- [ ] `npm test` passes — ~53 new M2 tests added on top of M1's 33 (19 generator + 4 scoping route + 6 refine route + 11 store + 4 export + 9 scoping-wizard component).
- [ ] `npx tsc --noEmit` clean.
- [ ] Manual: generate backlog, navigate stories, test regen-AC (new AC appear, story ID stable), test split (2 new stories replace the original, IDs change), test delete (modal appears, cancel leaves story, confirm removes), test table mode (click a title → wizard focuses that story), test markdown export (file downloads, priorities grouped, checkboxes formatted).
- [ ] Edit a story title directly in the wizard → persists after reload.
- [ ] Run the M1 XSS regression scenario against a story title containing `<script>` tags in the wizard — still escaped in the table view and in the markdown export.

---

## Self-Review Check

- **Spec coverage:**
  - G4 (scoping content, 5-15 stories with G/W/T AC) — ✓ Task 2 (generator), Task 3 (route).
  - G5 (scoping refinement with wizard, edit inline, split, regen AC, delete) — ✓ Task 4 (refine route), Task 5 (store actions), Task 7 (wizard UI).
  - G6 (markdown export grouped by priority) — ✓ Task 6, Task 7 uses it.
- **Placeholder scan:** no TBDs.
- **Type consistency:** `BacklogStory.id` always string (assigned by generator on parse); `AcceptanceCriterion.id` always string (assigned on parse + `handleAddAC` in wizard). `featureId` propagation through split covered in Task 2 parser. Priorities `"P0" | "P1" | "P2"` used consistently in types, generator, wizard, and export.

No gaps block M2 completion.
