# Solution Phase → Build Brief + Scoping Mode

- **Status:** Draft (ready for implementation planning)
- **Date:** 2026-04-24
- **Author:** Iceberg internal team (brainstorm with AI pair)
- **Relates to:** existing Solution phase (`src/app/api/solution/analyze`, `SOLUTION_PROMPT`)
- **Target milestone scope:** ~5-7 days / 3 milestones

---

## 1. Context

Today the Solution phase walks a founder through a 5-level product-design methodology (Strategy → UX Timing → Core Mechanics → Post-Interaction → Measurement). When Level 5 completes, `/api/solution/analyze` returns `isAllComplete: true` with a `productSpec` JSON. That spec is written to the Document Panel as a raw JSON blob under the "Product Spec" section, and the chat displays an assistant message summarizing the decisions.

The problem: **the founder has no clear next step**. The `productSpec` is conceptually complete but not actionable. They can't hand it to a PM or dev, can't break it into sprints, can't export a clean deliverable.

This spec adds two complementary finalization paths at the end of Level 5:

1. **Build Brief** — a ready-to-ship Markdown document (exec summary, personas, problem evidence, solution overview, MVP features with P0/P1/P2 prioritization, user flows, tech stack recommendation). One-click generation, downloadable as `.md` or PDF, copyable.
2. **Scoping Mode** — a guided flow that decomposes MVP features into user stories with Given/When/Then acceptance criteria, reviewable story-by-story in a mini-wizard, exportable as a Markdown backlog.

Both paths are presented as a **fork** via an inline card (`SolutionFinale`) in the chat, modeled after the existing `ResearchSummary` pattern at the end of the Research phase.

---

## 2. Goals

- **G1. Inline fork at end of Level 5.** When `solutionState.isComplete === true`, the chat displays `SolutionFinale` with two CTAs: `📄 Export Build Brief` and `📝 Enter Scoping Mode`.
- **G2. Brief content.** 7 sections: executive summary, user personas (from research), problem evidence (from research), solution overview (narrative synthesis of 5 levels), MVP features with P0/P1/P2 priority, user flows, tech stack recommendation.
- **G3. Brief exports.** Markdown in-app (rendered), download `.md`, copy to clipboard, download PDF.
- **G4. Scoping content.** Auto-drafted backlog of 5-15 user stories with Given/When/Then acceptance criteria, each linked to an MVP feature from the brief.
- **G5. Scoping refinement.** Mini-wizard walks through each story; user can edit title/description/AC inline, split a story into two, regenerate AC for one story, delete a story. Also a table view toggle.
- **G6. Scoping export.** Markdown list with checkboxes grouped by priority.
- **G7. Zero migration.** The `Phase` type (`"ideation" | "research" | "solution"`) is unchanged. No new phase, no store schema migration for existing projects.
- **G8. Persistence.** Brief and backlog are stored on the `Project` in Zustand + localStorage; they survive reloads.
- **G9. Research v2 compatibility.** The brief generator reads research from `project.researchReport` **or** `project.researchRuns[0].report` (whichever is present), so it works during and after the Research v2 migration.

---

## 3. Non-goals (explicitly out of scope)

- PDF server-side rendering (we use the native browser print dialog, same pattern as the existing `exportAsPDF` in `src/lib/export.ts`).
- Direct push to Jira or Linear via API (user does manual import from Markdown export).
- Notion / Google Docs / HTML / DOCX export.
- AI-generated wireframes, diagrams, or visual mockups in the brief.
- Go-to-market plan, pricing hypothesis, timeline/effort estimation, competitive landscape — these are future deliverables and can be added later as additional sections or new deliverable types.
- Version history for the brief or backlog (regenerate overwrites — a soft confirmation dialog is enough).
- Collaboration, comments, multi-user editing.
- CSV export for the backlog (markdown checkbox list is enough for MVP; CSV can come in a future milestone if users request it).
- A dedicated `"build"` phase in the sidebar (we chose Approach 1 — lightweight extension — over Approach 2 — new phase).
- A generic `Deliverable` abstraction for N types of outputs (we chose Approach 1 over Approach 3 — too abstract for only two types).

---

## 4. Success Criteria

- **SC1.** When the user completes Level 5 and `solutionState.isComplete` flips to `true`, the `ChatPanel` renders `SolutionFinale` with two CTAs above/below the assistant's summary message.
- **SC2.** Clicking `Export Build Brief` triggers `POST /api/solution/brief`, returns a valid `Brief` in < 15s, which is rendered by `BriefPreview` inline and also saved under the "Build Brief" section of the Document Panel.
- **SC3.** The user can download the brief as a `.md` file, copy the full markdown to clipboard, and download a PDF version — all from `BriefPreview`'s toolbar.
- **SC4.** Clicking `Enter Scoping Mode` triggers `POST /api/solution/scoping`, returns a `Backlog` with 5-15 stories in < 20s, and renders `ScopingWizard` inline.
- **SC5.** `ScopingWizard` has two views (wizard stepper and compact table). The user can edit any story's title, description, priority, and acceptance criteria. Changes persist to the store on blur.
- **SC6.** From the wizard, the user can regenerate one story's AC (calls `/api/solution/scoping/refine` with `action: "regenerate-ac"`), split one story into two (`action: "split"`), or delete it. Other stories are untouched.
- **SC7.** The user can export the backlog as a Markdown checkbox list grouped by priority.
- **SC8.** All artifacts (`project.brief`, `project.backlog`) persist in localStorage and survive page reload.
- **SC9.** A "Regenerate" button on `BriefPreview` and `ScopingWizard` opens a soft confirmation: "This will overwrite the current brief/backlog. Proceed?" before re-calling the API.
- **SC10.** A legacy project where `project.researchReport` exists (v1 path) still generates a brief correctly. A project using the new `project.researchRuns` (v2 path) also works.

---

## 5. Architecture Overview

### 5.1 Current flow

```
Ideation → Research → Solution (5 levels) → Document Panel shows ProductSpec JSON
```

The Solution phase ends silently — no finalization UI, no actionable deliverable.

### 5.2 Target flow

```
Ideation → Research → Solution (5 levels)
                        ↓
                 [solutionState.isComplete === true]
                        ↓
                  <SolutionFinale>
                   ↙           ↘
       [Export Brief]       [Enter Scoping Mode]
            ↓                       ↓
  POST /api/solution/brief   POST /api/solution/scoping
            ↓                       ↓
     project.brief set       project.backlog set
            ↓                       ↓
     <BriefPreview>         <ScopingWizard>
      (MD + exports)      (wizard / table + MD export)
```

Either path can be re-run via a Regenerate button. Both artifacts coexist — a user can generate a brief, then enter scoping mode later, or vice-versa.

### 5.3 File structure

```
src/components/chat/
├── solution-finale.tsx          # NEW — inline fork card (2 CTAs)
├── brief-preview.tsx            # NEW — markdown + exports toolbar
├── scoping-wizard.tsx           # NEW — stepper + table view + MD export
└── ...                          # existing components unchanged

src/lib/
├── brief-generator.ts           # NEW — prompts, JSON schema validation, markdown serializer
├── scoping-generator.ts         # NEW — same for backlog + story refinement
├── export.ts                    # EXISTING — extended with brief/backlog helpers
└── utils.ts                     # EXISTING — unchanged

src/app/api/solution/
├── analyze/route.ts             # EXISTING — unchanged
├── welcome/route.ts             # EXISTING — unchanged
├── brief/route.ts               # NEW — POST, generates Brief
├── scoping/route.ts             # NEW — POST, generates Backlog
└── scoping/refine/route.ts      # NEW — POST, regenerates/splits one story

src/types/index.ts               # MODIFIED — new types appended
src/store/project-store.ts       # MODIFIED — new actions for brief/backlog
```

No existing file is deleted. The `SOLUTION_PROMPT` and 5-level analysis flow are untouched.

---

## 6. Data Model & Types

All new types are appended at the end of `src/types/index.ts`.

```ts
// ============================================================
// Solution Finalization — Brief + Backlog
// Spec: docs/superpowers/specs/2026-04-24-solution-brief-scoping-design.md
// ============================================================

export interface Persona {
  name: string;           // e.g. "Crypto Newbie Nina"
  description: string;    // 1-2 sentences
  quote?: string;         // direct quote from research
  painPoints: string[];
  goals: string[];
}

export interface MvpFeature {
  id: string;
  title: string;
  priority: "P0" | "P1" | "P2";
  description: string;
  userStoryIds?: string[]; // backlinks to backlog.stories, populated after scoping
}

export interface UserFlow {
  name: string;           // e.g. "Sign up & first purchase"
  steps: string[];        // ordered list
}

export interface TechStackRecommendation {
  frontend: string;
  backend: string;
  database: string;
  hosting: string;
  thirdPartyApis: string[];
  reasoning: string;      // why this stack fits the problem
}

export interface Brief {
  id: string;
  projectId: string;
  generatedAt: string;    // ISO
  executiveSummary: string;          // 3-5 sentences
  personas: Persona[];
  problemEvidence: {
    problem: string;
    intensity: number;
    mentions: number;
    quote?: string;
    sources: number;
  };
  solutionOverview: string;          // narrative synthesis of the 5 levels
  mvpFeatures: MvpFeature[];
  userFlows: UserFlow[];
  techStack: TechStackRecommendation;
  markdown: string;                   // pre-rendered by the server, ready for display/export
}

export interface AcceptanceCriterion {
  id: string;
  given: string;
  when: string;
  then: string;
}

export interface BacklogStory {
  id: string;
  featureId?: string;                 // link to MvpFeature.id (optional if user adds stories manually)
  title: string;                      // "As a X, I want Y, so that Z"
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

And the `Project` interface is extended:

```ts
export interface Project {
  // ... existing fields
  brief?: Brief;
  backlog?: Backlog;
}
```

---

## 7. UI / Flow

All new UI lives in the chat panel's solution phase area; no change to sidebar, dashboard, or phase navigation.

### 7.1 `<SolutionFinale>`

**When it renders:** In `ChatPanel`, when `currentPhase === "solution"` and `project.solutionState?.isComplete === true` **and** at least one of (`project.brief`, `project.backlog`) is missing. When both exist, the card disappears — regeneration is handled by individual CTAs inside `BriefPreview` and `ScopingWizard`.

**Layout — both missing (default case):**

```
┌─────────────────────────────────────────────────┐
│  ✨  Your product spec is ready                │
│     What do you want to do next?                │
│                                                 │
│  ┌─────────────────────┐  ┌───────────────────┐ │
│  │ 📄 Export Build     │  │ 📝 Enter Scoping  │ │
│  │    Brief            │  │    Mode           │ │
│  │                     │  │                   │ │
│  │ A lean PRD you can  │  │ Decompose MVP     │ │
│  │ hand to a dev or    │  │ features into     │ │
│  │ PM to start build.  │  │ user stories with │ │
│  │                     │  │ Given/When/Then   │ │
│  │ ~30 seconds         │  │ acceptance.       │ │
│  └─────────────────────┘  └───────────────────┘ │
└─────────────────────────────────────────────────┘
```

**Layout — one artifact generated (e.g. brief only):**

```
┌─────────────────────────────────────────────────┐
│  ✅  Brief generated · 2 mins ago               │
│                                                 │
│  Complete the flow with:                        │
│  ┌───────────────────────────────────────────┐  │
│  │ 📝 Enter Scoping Mode                     │  │
│  │ Break the MVP into user stories with AC.  │  │
│  └───────────────────────────────────────────┘  │
└─────────────────────────────────────────────────┘
```

Symmetric layout when backlog exists but brief doesn't.

Once a CTA is clicked, the card either hides (if this was the last missing artifact) or transitions to the "one artifact generated" layout. The generated `BriefPreview` / `ScopingWizard` renders below the card (or in its place). Each preview has its own Regenerate button; `SolutionFinale` itself never shows regenerate actions — it's strictly about the initial fork.

### 7.2 `<BriefPreview>`

**When it renders:** When `project.brief` exists.

**Layout:**

- Header: Brief title (auto-derived from `executiveSummary` first clause), generated timestamp, `[🔄 Regenerate]` button
- Toolbar (sticky): `[📋 Copy]` `[⬇ Download .md]` `[⬇ Download PDF]`
- Body: rendered markdown (reuses `SimpleMarkdown` from `deep-research.tsx`), max-h-[600px], scrollable
- Footer: "Also saved in the Document Panel as 'Build Brief'" with link to open doc panel

**Regenerate confirmation:** modal "This will replace the current brief. Proceed?" with [Cancel] [Regenerate]. On confirm, re-calls `POST /api/solution/brief`.

### 7.3 `<ScopingWizard>`

**When it renders:** When `project.backlog` exists.

**Two views** (tabs at the top):

**Wizard mode (default):**

```
┌─────────────────────────────────────────────────┐
│  Story 3 of 12                [Table view ▸]    │
│  ─────────                                      │
│  Priority: [P0 ▾]       Estimate: [M ▾]         │
│                                                 │
│  Title: [As a crypto newbie, I want to...]     │
│                                                 │
│  Description (optional)                         │
│  [_______________________________________]      │
│                                                 │
│  Acceptance Criteria (3):                       │
│                                                 │
│  ┌───────────────────────────────────────────┐ │
│  │ Given [I'm on the checkout page...]       │ │
│  │ When  [I click "Buy"...]                  │ │
│  │ Then  [I see the confirmation...]   [🗑]  │ │
│  └───────────────────────────────────────────┘ │
│  ...                                            │
│  [+ Add acceptance criterion]                   │
│                                                 │
│  Actions:                                       │
│  [◀ Previous]  [🔄 Regenerate AC] [✂ Split]    │
│                     [Next ▶] [🗑 Delete story]  │
└─────────────────────────────────────────────────┘
```

**Table mode:**

```
┌────────────────────────────────────────────────────┐
│ Pri │ Title              │ AC │ Est │             │
│─────┼────────────────────┼────┼─────┼─────────────│
│ P0  │ As a user I want…  │ 3  │ M   │ [expand ▸]  │
│ P0  │ As an admin I…     │ 2  │ S   │ [expand ▸]  │
│ P1  │ As a user I want…  │ 4  │ L   │ [expand ▸]  │
└────────────────────────────────────────────────────┘
[⬇ Export Markdown]   [🔄 Regenerate backlog]
```

Expanding a row shows the same fields as the wizard, inline.

**Edits** (title, description, priority, estimate, AC fields) are persisted to the store on blur via `updateStory`.

**Split action:** opens a dialog "Describe the 2 new stories" with 2 text fields + AI-assisted prefill. Calls `POST /api/solution/scoping/refine` with `action: "split"`; response returns 2 new stories replacing the original.

**Regenerate AC action:** calls `POST /api/solution/scoping/refine` with `action: "regenerate-ac"`; response returns the same story with a fresh AC list; confirmation dialog before replacing.

### 7.4 Integration with Document Panel

When a brief is generated, its markdown is also written to a document section titled `Build Brief` (created if missing, otherwise replaced). The user can thus view the brief either inline in the chat (`BriefPreview`) or in the persistent Document Panel.

The backlog is **not** automatically mirrored to the Document Panel (too structured for the markdown section model) — it lives only in `project.backlog` and `ScopingWizard`. The exported Markdown can be manually added via copy-paste if desired.

---

## 8. Data & Persistence

| Data | Where | Lifecycle |
| ---- | ----- | --------- |
| `Brief` | `project.brief` in Zustand + localStorage | Lives with project; regenerate overwrites |
| `Backlog` | `project.backlog` in Zustand + localStorage | Lives with project; regenerate overwrites; per-story edits via `updateStory` |
| `BriefPreview` UI state (scroll, tab) | Component local state | Reset on unmount |
| `ScopingWizard` current story index, view mode | Component local state | Reset on unmount |
| PDF generation | Fully client-side via `window.print()` | Ephemeral; not stored |

Size estimate: Brief ~3-5 KB, Backlog ~10-20 KB per project. 100 projects = ~2 MB total in localStorage. Comfortable margin (localStorage limit is usually 5-10 MB).

### 8.1 Store actions (new)

Added to `ProjectState` interface and the `create()` implementation in `src/store/project-store.ts`:

```ts
setBrief(brief: Brief): void;
getBrief(): Brief | undefined;
clearBrief(): void;

setBacklog(backlog: Backlog): void;
getBacklog(): Backlog | undefined;
updateStory(storyId: string, patch: Partial<BacklogStory>): void;
splitStory(storyId: string, newStories: BacklogStory[]): void;
deleteStory(storyId: string): void;
clearBacklog(): void;
```

All of these operate on `currentProjectId`; they no-op if no current project.

---

## 9. API Routes (detailed)

### 9.1 `POST /api/solution/brief`

**Request:**

```ts
{
  projectId: string;
  productSpec: ProductSpec;
  selectedProblem?: ResearchProblem;
  researchReport?: ResearchReport;  // either legacy or v2 latest
}
```

**Response:**

```ts
{ brief: Brief }
```

**Process:**

1. Validate request has `projectId` and `productSpec`.
2. Build a single structured prompt for Gemini (see §10.1).
3. Call Gemini with `generationConfig.responseMimeType: "application/json"` and a temperature of 0.4.
4. Parse the JSON response with a manual schema guard (validates required fields, types).
5. If parse fails → 1 retry with the prompt "Return strict JSON only, no prose". If still fails → 500 with `{ error: "Failed to generate brief", hint: "retry" }`.
6. Serialize the JSON brief to Markdown server-side (deterministic template — ensures consistent formatting regardless of model output).
7. Return `{ brief }`.

**Errors:** Missing `GEMINI_API_KEY` → 500. Gemini 4xx/5xx → 502 with `detail`. JSON parse fail after retry → 500.

### 9.2 `POST /api/solution/scoping`

**Request:**

```ts
{
  projectId: string;
  productSpec: ProductSpec;
  mvpFeatures?: MvpFeature[];   // if brief was already generated, pass its features for consistency
  selectedProblem?: ResearchProblem;
}
```

**Response:**

```ts
{ backlog: Backlog }
```

**Process:** same structure as /brief, but prompt targets backlog generation (see §10.2). Temperature 0.5. Target 5-15 stories per backlog, enforced by prompt.

### 9.3 `POST /api/solution/scoping/refine`

**Request:**

```ts
{
  projectId: string;
  story: BacklogStory;
  context: {
    productSpec: ProductSpec;
    relatedFeature?: MvpFeature;
    otherStoryTitles?: string[];  // to avoid duplicates on split
  };
  action: "regenerate-ac" | "split" | "refine-title";
}
```

**Response:**

```ts
{ stories: BacklogStory[] }  // 1 for regenerate-ac/refine-title, 2 for split
```

**Process:** prompt dispatches on `action`. Temperature 0.6 (more creative for refinement).

---

## 10. LLM Prompt Strategy

All prompts use Gemini (existing infrastructure). Each prompt has a system instruction in English and a strict JSON schema description. We force JSON via `responseMimeType: "application/json"` and additionally prefix the schema description with "Return STRICT JSON only, no markdown fences, no prose". On parse failure, one retry with an even more explicit "REPLY WITH ONLY VALID JSON, NO OTHER CHARACTERS".

### 10.1 Brief prompt (simplified)

Inputs compiled into the prompt:

- The full `productSpec` (5 sections: strategy, userExperience, coreMechanics, resultsAndTrust, measurement)
- The `selectedProblem` (problem, intensity, evidence, quote, solutions) if present
- The `researchReport`: title, top 5 problems with quotes, insights list, agent names
- The project's `name`

Prompt outline:

```
You are an expert product strategist writing a lean build brief.

TOPIC: <project name>
RESEARCH SUMMARY: <top problems, quotes, insights>
SELECTED PROBLEM: <problem + evidence + quote>
PRODUCT SPEC (5 levels):
  Strategy: ...
  UX: ...
  Mechanics: ...
  Results & Trust: ...
  Measurement: ...

Write a lean PRD in JSON. Output schema:
{
  "executiveSummary": "3-5 sentence pitch",
  "personas": [{
    "name": "...",
    "description": "...",
    "quote": "... (from research)",
    "painPoints": ["..."],
    "goals": ["..."]
  }],
  "problemEvidence": { ... },
  "solutionOverview": "narrative 2-3 paragraphs",
  "mvpFeatures": [{
    "id": "slug",
    "title": "...",
    "priority": "P0" | "P1" | "P2",
    "description": "..."
  }],
  "userFlows": [{ "name": "...", "steps": ["..."] }],
  "techStack": {
    "frontend": "...",
    "backend": "...",
    "database": "...",
    "hosting": "...",
    "thirdPartyApis": ["..."],
    "reasoning": "why this stack fits"
  }
}

RULES:
- Personas MUST be grounded in research quotes when available
- MVP features: at least 3 P0, 1-2 P1, 0-2 P2 (total 4-8 features)
- Tech stack: prefer mainstream, production-ready choices
- Return STRICT JSON only
```

Max output tokens: 4000.

**Markdown serializer:** deterministic server-side code that takes the parsed JSON and produces a formatted Markdown document with headings, bullet lists, and a "Generated on <date>" footer. Not done by the LLM, so output is stable and formattable.

### 10.2 Scoping prompt (backlog draft)

Inputs:

- `productSpec` (for context on decisions)
- `mvpFeatures` (if already present from brief; else auto-derived from productSpec.coreMechanics + results)
- `selectedProblem` (for user-facing language)

Prompt outline:

```
You are a senior PM breaking down MVP features into user stories.

MVP FEATURES:
  F1. <title> (P0) — <description>
  F2. <title> (P0) — <description>
  ...

For each feature, produce 1-3 user stories. Each story:
- title in format "As a [persona], I want [action], so that [outcome]"
- description (optional, 1 sentence)
- acceptanceCriteria: array of 2-4 Given/When/Then blocks
- priority (inherit from feature)
- estimate: t-shirt size (XS/S/M/L/XL)

Output JSON array of BacklogStory. Return STRICT JSON only.

Total stories: between 5 and 15 across all features.
```

Max output tokens: 4000. If truncated (detectable by checking whether JSON closed cleanly), retry with the same prompt but prefixed with "Return only the essential 10 stories, concise AC".

### 10.3 Refine prompt

Dispatches on `action`:

- **regenerate-ac**: takes the story, asks for a fresh AC list (2-4 items) without touching title/description.
- **split**: takes the story, asks for 2 stories that together cover the original's scope (no overlap, no loss).
- **refine-title**: asks for a better title in "As a X, I want Y, so that Z" format.

Max output tokens: 1500.

---

## 11. Export implementations

All exports reuse the helpers already in `src/lib/export.ts` — `copyToClipboard`, `downloadFile`, and the print-dialog PDF pattern (`exportAsPDF` + `generatePDFHTML`). We extend that file with brief- and backlog-specific functions rather than inventing a new export mechanism. **No new dependencies are added.**

### 11.1 Brief — Markdown download

New function `exportBriefAsMarkdown(brief: Brief)` added to `src/lib/export.ts`, using the existing `downloadFile` helper:

```ts
export function exportBriefAsMarkdown(brief: Brief, projectName: string) {
  const filename = `${slugify(projectName)}-brief.md`;
  downloadFile(brief.markdown, filename, "text/markdown");
}
```

### 11.2 Brief — Copy to clipboard

Directly reuses the existing `copyToClipboard(text: string)` helper:

```ts
await copyToClipboard(brief.markdown);
// toast "Brief copied to clipboard"
```

### 11.3 Brief — PDF (via print dialog)

Same pattern as the existing `exportAsPDF(doc: Document)` function — generates styled HTML, opens a new window, calls `window.print()`. The user picks "Save as PDF" from the browser's print dialog, which produces a pixel-perfect PDF with no extra dependencies.

New function `exportBriefAsPDF(brief: Brief, projectName: string)` + helper `generateBriefPDFHTML(brief: Brief, projectName: string): string` (analogous to the existing `generatePDFHTML`, but takes a Brief instead of a Document and renders its 7 sections with the same Inter-font styled CSS).

Trade-off vs. `jspdf` alternatives:
- **Pro**: zero new deps, native browser rendering (fonts, hyphenation, page breaks all work), user-in-control of paper size/margins via print dialog.
- **Con**: requires one extra click from the user ("Save as PDF" in the dialog). Acceptable — matches existing UX for document export.

### 11.4 Backlog — Markdown export

New function `exportBacklogAsMarkdown(backlog: Backlog, projectName: string)` generates on-the-fly from `backlog.stories`, grouped by priority:

```md
# Product Backlog

_Generated on 2026-04-24_

## P0 — Critical

- [ ] **As a crypto newbie, I want to select my hardware wallet brand, so that I can start the setup.**
  - [ ] **Given** I'm on the wallet selection screen, **when** I click a brand, **then** the setup flow starts for that brand.
  - [ ] **Given** no brand is selected, **when** I click "Continue", **then** I see a validation error.
- [ ] **As an admin, ...**

## P1 — Important

- [ ] ...

## P2 — Nice to have

- [ ] ...
```

Downloaded via the existing `downloadFile` helper.

### 11.5 New dependencies

**None.** All exports reuse `src/lib/export.ts` helpers and the native `window.print()` API.

---

## 12. Testing Strategy

### 12.1 Unit tests (Vitest, existing infra)

- `src/lib/brief-generator.ts` — 5-6 tests covering:
  - `buildPrompt` composes correctly from `productSpec` + `researchReport`
  - `parseBriefJSON` accepts valid JSON and rejects malformed
  - `serializeBriefToMarkdown` produces expected structure for a fixture brief
  - Schema validation catches missing required fields

- `src/lib/scoping-generator.ts` — 4-5 tests covering:
  - `buildScopingPrompt` inserts `mvpFeatures` correctly
  - `buildRefinePrompt` branches by action
  - `parseBacklogJSON` enforces at least 1 story, each with required fields

- `src/lib/export.ts` — 3 tests:
  - `briefToMarkdownBlob` smoke test (returns a non-empty Blob with correct MIME)
  - `backlogToMarkdown` produces grouped output with correct priority order
  - PDF: smoke test that `generateBriefPDFHTML` produces a non-empty HTML string with the 7 expected sections (no visual check on actual PDF)

### 12.2 Integration tests (route-level)

- `POST /api/solution/brief` — 2 tests:
  - Happy path: Gemini mock returns valid JSON → route returns `{ brief }` with all fields
  - Gemini returns invalid JSON twice → route returns 500

- `POST /api/solution/scoping` — 2 tests (happy, invalid JSON)

- `POST /api/solution/scoping/refine` — 3 tests (one per action)

### 12.3 Component tests (optional for MVP)

- `SolutionFinale` renders 2 CTAs when `isComplete && !brief && !backlog`
- `SolutionFinale` renders just the missing CTA when one artifact is present
- `ScopingWizard` wizard mode advances on Next/Previous

### 12.4 E2E (stretch goal, not blocking)

1 Playwright scenario: create project → complete ideation + research (mocked) → complete Level 5 solution (mocked Gemini analyze) → click `Export Brief` → see `BriefPreview` → click `Download .md` → verify file downloaded.

### 12.5 Target coverage

`src/lib/brief-generator.ts` and `src/lib/scoping-generator.ts` should reach 80%+ line coverage. Routes should have at least one happy-path integration test each. Components are best-effort for MVP.

---

## 13. Risks & Mitigations

| Risk | Severity | Mitigation |
| ---- | -------- | ---------- |
| Gemini returns invalid JSON | High | `responseMimeType: "application/json"` + schema validation + 1 automatic retry with stricter prompt; on second fail, clear 500 to user with "Regenerate" button always visible. |
| Brief too generic (doesn't use research specifics) | Medium | Prompt explicitly inserts research quotes + the selected problem; includes few-shot example in system prompt. Spot-check during M1 with 3-4 real projects. |
| PDF rendering broken in some browsers | Low | Uses the native print dialog (`window.print()`) — already proven in the existing Document Panel export. Works on all major browsers. Markdown export stays the primary distribution path; PDF is "nice to have". |
| Scoping stories don't match MVP features | Low | Pass `mvpFeatures` explicitly (not just productSpec). Prompt enforces 1:N feature→stories mapping and includes feature IDs in the output for backlink. |
| User loses brief/backlog on regenerate by accident | Low | Soft confirmation dialog before regenerate; button requires 2 clicks. |
| Brief exceeds Gemini output limit | Medium | `maxOutputTokens: 4000` is enough for 7 well-structured sections. If truncated (detected by checking if JSON closes cleanly), auto-retry with a "keep it concise" suffix. As a last resort, split into 2 calls (personas+problem first, then mvp+flows+stack). |
| localStorage quota exceeded (many projects) | Low | Artifacts are text, <25 KB per project. 100 projects ≈ 2 MB, well under quota. If a user hits the limit, warn them and offer to delete old projects. |
| Legacy project (no `researchReport`, no `researchRuns`) | Low | Brief generator tolerates missing research fields; skips personas and problem evidence sections gracefully; the generated brief is thinner but still useful. |
| Breaking change for existing Solution phase users mid-conversation | Medium | `SolutionFinale` only renders when `isComplete === true`; existing flows with `isComplete !== true` are untouched. Tested explicitly in M1. |

---

## 14. Milestones

### Milestone 1 — Brief (2-3 days)

**Goal:** End-to-end Brief flow — user completes Level 5, clicks "Export Build Brief", sees the rendered markdown inline, can copy/download.

- Types: `Persona`, `MvpFeature`, `UserFlow`, `TechStackRecommendation`, `Brief` added to `src/types/index.ts`, plus `Project.brief?: Brief`.
- Store actions: `setBrief`, `getBrief`, `clearBrief`.
- `src/lib/brief-generator.ts` with `buildPrompt`, `parseBriefJSON`, `serializeBriefToMarkdown`; unit tests.
- `POST /api/solution/brief` route with Gemini call + schema validation + retry; integration test with mocked Gemini.
- `SolutionFinale` component (only "Export Brief" CTA active; "Scoping" CTA disabled with tooltip "Coming soon in Milestone 2").
- `BriefPreview` component (markdown render + `[Copy] [Download .md]`; no PDF yet).
- Integration with Document Panel: brief saved as a "Build Brief" section.
- Regenerate button with soft confirm.

**Exit criteria:**
- A user can complete a solution on a real project and generate a brief.
- Markdown export downloads successfully.
- All tests pass (`npm test`), TypeScript clean (`npx tsc --noEmit`).
- The brief contains specific quotes from the research (not generic language).

### Milestone 2 — Scoping Mode (2-3 days)

**Goal:** End-to-end Scoping flow — user generates a backlog, walks through stories in the wizard, edits AC, splits a story, exports markdown.

- Types: `AcceptanceCriterion`, `BacklogStory`, `Backlog`, `Project.backlog?: Backlog`.
- Store actions: `setBacklog`, `updateStory`, `splitStory`, `deleteStory`, `clearBacklog`.
- `src/lib/scoping-generator.ts` with `buildScopingPrompt`, `buildRefinePrompt`, JSON parsing; unit tests.
- `POST /api/solution/scoping` and `POST /api/solution/scoping/refine` routes; integration tests per action.
- `ScopingWizard` component with wizard + table views, inline edits, split/regen/delete actions.
- Markdown backlog export (grouped by priority).
- Activate "Enter Scoping Mode" CTA in `SolutionFinale`.
- When brief and backlog both exist, `SolutionFinale` becomes a compact dual summary.

**Exit criteria:**
- A user can generate a backlog from a real project.
- The wizard supports navigation, edits, split, regen, delete.
- Markdown export produces the expected format.
- All tests pass.

### Milestone 3 — PDF + Polish (1 day)

**Goal:** Ship the final export format and smooth rough edges.

- Implement `exportBriefAsPDF` + `generateBriefPDFHTML` in `src/lib/export.ts`, following the existing `exportAsPDF` / `generatePDFHTML` pattern (print dialog).
- Add "Save as PDF" button to `BriefPreview` toolbar.
- Empty states: if an API call fails, show error card with retry.
- Loading states: spinner inside CTA buttons while generating; skeleton in `BriefPreview` / `ScopingWizard` while loading.
- Final spot-check on 3 real projects across B2B and B2C problems.
- Create `docs/solution-finalization/milestone-1-done.md` summary file with a status snapshot (same style as the Research v2 plan's final status doc).

**Exit criteria:**
- All success criteria SC1-SC10 met.
- Brief print dialog works on Chrome and Firefox (Safari tested manually if time permits).
- No regression: existing Solution phase flows still work for projects that haven't reached `isComplete`.
- No new npm dependencies in `package.json`.

### Estimated total: 5-7 working days.

---

## 15. Open Questions (decided by default, flag for re-decision)

- **Q1. Should the brief include a "Next Steps" section?** Decision: not in MVP (user didn't request it among the 7 sections). If feedback asks for it, we add a simple "Recommended first 3 actions" subsection to the brief prompt.
- **Q2. Should the backlog support drag-to-reorder stories?** Decision: not in MVP. Priority field is enough; ordering is a future polish item.
- **Q3. Should the `SolutionFinale` CTAs stay visible even after both artifacts are generated, or collapse into a simple summary?** Decision: collapse into a compact dual summary with regenerate options. Explicit in §7.1.
- **Q4. Do we version briefs / keep history?** Decision: no for MVP (regenerate overwrites with soft confirm). If users regret overwrites often, we add a simple `brief.history: Brief[]` slice later.
- **Q5. Should exports include the full research report as an appendix?** Decision: no for MVP. The full report is already accessible in the Document Panel under "Research Report". Keeping the brief focused on the build.
- **Q6. Should we lock some parts of the brief from regeneration (e.g., manual edits by the user)?** Decision: no for MVP. The brief is a single regeneratable artifact. Users who want to keep edits can download, edit externally, and reupload (upload not in MVP — they can keep a local copy).
- **Q7. Integration with Research v2.** Decision: the brief generator reads from `project.researchReport` OR `project.researchRuns[0].report` (whichever is present). Covered by §9.1 request schema and implementation logic. No breaking change when v2 lands.
- **Q8. Should we wait for Research v2 to ship before building this?** Decision: no, they're independent tracks. This spec works with the current v1 research output and will seamlessly pick up v2 once the legacy wrapper (documented in the Research v2 spec §8.4) is in place.
