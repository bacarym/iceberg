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

const MIN_BACKLOG_STORIES = 5;
const MAX_BACKLOG_STORIES = 15;

export function parseBacklogJSON(raw: string, projectId: string): Backlog | null {
  let arr: unknown;
  try {
    arr = JSON.parse(stripFences(raw));
  } catch {
    return null;
  }
  if (!Array.isArray(arr) || arr.length === 0) return null;
  if (arr.length < MIN_BACKLOG_STORIES || arr.length > MAX_BACKLOG_STORIES) return null;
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

  if (!parsed || typeof parsed !== "object") return null;
  const p = parsed as { title?: unknown };
  if (typeof p.title !== "string" || p.title.length === 0) return null;
  return [{ ...original, title: p.title }];
}
