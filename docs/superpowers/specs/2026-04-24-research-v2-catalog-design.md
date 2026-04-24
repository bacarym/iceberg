# Research v2 — Catalog + Plan Editor + Multi-Source (Apify)

- **Status:** Draft (ready for implementation planning)
- **Date:** 2026-04-24
- **Author:** Iceberg internal team (brainstorm with AI pair)
- **Supersedes:** current `/api/research/{route,smart,deep,plan}` routes
- **Target milestone scope:** ~2-3 weeks / 3 milestones

---

## 1. Context

Iceberg is an internal AI product-discovery tool with three phases: **Discover**, **Validate** (research), **Solution**. Today the research phase uses a single route (`/api/research/smart/route.ts`, 850 lines) that:

1. Asks Gemini to generate 3-6 ad-hoc agents for a topic
2. Runs each agent via Tavily (web search)
3. Synthesizes a Markdown report with top problems, intensities, quotes

Key limits we want to address:

- **Source coverage**: only Tavily (web snippets) — we miss rich Reddit threads, X/Twitter posts, YouTube transcripts, ProductHunt launches
- **No control**: users can't see/edit the plan before it runs, can't re-run a single agent, can't add a custom angle
- **Opaque generation**: Gemini invents agents from scratch each time → unpredictable, hard to test
- **One-shot**: no iteration, no incremental deepening

The user has an **Apify API key** that unlocks deep scraping for Reddit/Twitter/YouTube/ProductHunt and many others.

This is an **internal tool** — no auth, no landing, no public sharing. Single-user/small-team context, simpler constraints.

---

## 2. Goals

- **G1. Richer sources.** Integrate 5 sources via Apify + keep Tavily as fallback/generic, plus HN Algolia (free, structured).
- **G2. Editable plans.** Users see the agent plan before running, can add/remove/modify agents, change queries and source params.
- **G3. Iteration.** Re-run a single agent; add a custom agent to a completed run; see cost and time estimates.
- **G4. Traceability.** Every quote/finding in the final report is linked to its source agent and URL.
- **G5. Robust.** An agent failure does not kill the run; Tavily is an automatic fallback.
- **G6. Extensible.** Adding a new source is a one-file change in `src/lib/research/sources/` plus catalog entries.
- **G7. Testable.** Each source has fixtures; orchestrator and parsers have unit tests.

---

## 3. Non-goals (explicitly out of scope for v2 MVP)

- Real-time conversational research agent with tool calling (the "Option C" of the brainstorm — future v3).
- Public sharing of reports (read-only URLs).
- Side-by-side comparison of two runs.
- Scheduled re-runs or background monitoring.
- Advanced credibility scoring (auto-ranking by upvotes/author age/etc).
- Agents for LinkedIn, TikTok, Instagram, GitHub issues (not in MVP catalog).
- Budget dashboards and cost history (simple per-run estimate is enough).
- Authentication, multi-tenancy, teams — tool stays internal.

---

## 4. Success Criteria

- **SC1.** A user can launch a research with 6+ agents across 5+ sources on any topic, without code changes.
- **SC2.** A user can edit the plan before running (change query, swap source, add/remove agent) and the cost estimate updates live.
- **SC3.** An Apify actor failure (DOM change, rate limit, timeout) does not fail the whole run; the user sees a clear per-agent error and optionally an auto-fallback result.
- **SC4.** A user can navigate away mid-run and return to a still-running or completed run without loss.
- **SC5.** A user can re-run one agent or add a new agent on a completed run; the synthesis is recomputed.
- **SC6.** Adding a sixth Apify source (e.g. G2) later requires: 1 file in `sources/`, 1-N entries in `catalog.ts`, fixtures, tests. No changes to orchestrator or UI.
- **SC7.** Legacy projects with the old `researchReport` format still open and display correctly (read-only).

---

## 5. Architecture Overview

### 5.1 Current flow (v1)

```
[topic + context]
    → Gemini generates 3-6 agents (opaque prompts)
    → Tavily x N (single source)
    → Gemini synthesizes
    → Report
```

### 5.2 Target flow (v2)

```
[topic + context]
    → Gemini generates PLAN (selects agents from catalog, fills query/focus)
    → PLAN EDITOR (user reviews, edits, adds, removes)
    → Dispatch by agentType
       ├─ Tavily (reddit old, G2 via search, generic-web)
       ├─ Apify actors (Reddit, Twitter, YouTube, ProductHunt)
       └─ HN Algolia (free public API)
    → Per-agent: fetch → analyze (Gemini) → {items, quotes, analysis}
    → Gemini synthesizes final report with traceable citations
    → Post-run: re-run agent / add custom agent / cancel
```

### 5.3 Code structure

```
src/lib/research/
├── catalog.ts                 # Static agent definitions (exports AGENT_CATALOG)
├── sources/
│   ├── index.ts               # Source registry (maps SourceId → Source module)
│   ├── types.ts               # SourceModule interface
│   ├── apify-client.ts        # Shared ApifyClient (start → poll → parse)
│   ├── apify-reddit.ts
│   ├── apify-twitter.ts
│   ├── apify-youtube.ts
│   ├── apify-producthunt.ts
│   ├── tavily.ts              # Existing Tavily wrapper, refactored to SourceModule
│   └── hn-algolia.ts          # Free public API, no Apify
├── orchestrator.ts            # Plan execution, fallback handling, run state persistence
├── synthesizer.ts             # Gemini synthesis of final report from AgentRunResult[]
├── planner.ts                 # Gemini generates a ResearchPlan (draft)
├── cost-estimator.ts          # Given a plan, estimate USD cost
└── run-store.ts               # Filesystem persistence: .runs/[runId].json

src/app/api/research/
├── plan/route.ts              # POST — generate a draft plan from topic+context+mode
├── run/route.ts               # POST — action dispatcher (start, rerun-agent, add-agent, cancel)
└── run/[runId]/route.ts       # GET — status + partials for polling

src/components/chat/
├── research-plan-editor.tsx   # NEW — plan editing UI (state 1)
├── research-running.tsx       # NEW — progress UI with per-agent status (state 2)
├── research-summary.tsx       # EXISTING — reused for state 3
└── agent-custom-form.tsx      # NEW — modal for add/edit custom agent
```

Routes to be **deleted** after migration: `src/app/api/research/route.ts`, `src/app/api/research/smart/route.ts`, `src/app/api/research/deep/route.ts`. The file at `src/app/api/research/plan/route.ts` stays at the same path but its contents are fully rewritten — the v1 planner logic is replaced by the catalog-aware v2 planner described in §9.1.

---

## 6. Catalog & Types

### 6.1 Source abstraction

```ts
// src/lib/research/sources/types.ts
export interface SourceModule {
  id: SourceId;
  displayName: string;
  fetch(params: FetchParams): Promise<SourceFetchResult>;
  estimateCost(params: FetchParams): number; // USD
}

export interface FetchParams {
  query: string;
  maxItems: number;
  extraParams?: Record<string, unknown>; // source-specific (subreddit, sort, time, etc.)
  signal?: AbortSignal;
}

export interface SourceFetchResult {
  items: SourceItem[];
  costUsd: number;
  durationMs: number;
  warnings: string[]; // e.g. "Rate limited, partial results"
}

export interface SourceItem {
  title: string;
  url: string;
  content: string;        // full text — post body, comment thread, transcript, review, etc.
  author?: string;
  score?: number;         // upvotes, likes, ratings
  timestamp?: string;     // ISO
  domain: string;         // e.g. "reddit.com", "x.com"
  sourceId: SourceId;
  // Source-specific metadata preserved for downstream use:
  meta?: Record<string, unknown>;
}
```

### 6.2 Agent definition

```ts
export type SourceId =
  | "apify-reddit"
  | "apify-twitter"
  | "apify-youtube"
  | "apify-producthunt"
  | "hn-algolia"
  | "tavily";

export type AgentCategory = "complaints" | "reviews" | "discussions" | "comparisons";

export interface AgentDefinition {
  id: string;                      // kebab-case, e.g. "reddit-complaints"
  name: string;                    // "Reddit Complaints Hunter"
  emoji: string;
  sourceId: SourceId;
  description: string;             // 1-2 lines, shown in UI
  category: AgentCategory;
  queryTemplate: string;           // e.g. "{topic} problems OR frustrated OR broken"
  sourceParams: Record<string, unknown>; // defaults: { sort: "top", time: "year", maxItems: 20 }
  intensityWeight: number;         // 0..1, feeds into synthesis weighting
  minResultsToBeUseful: number;    // under this threshold, agent marked "weak signal" in UI
}
```

### 6.3 Plan & run types

```ts
export type AgentRunStatus = "pending" | "running" | "done" | "error" | "skipped";

export interface AgentRunResult {
  itemsCount: number;
  durationMs: number;
  costEstimateUsd: number;
  items: SourceItem[];              // raw fetch, kept for traceability
  analysis?: {
    keyProblems: string[];
    userQuotes: Array<{ text: string; url: string; author?: string; score?: number }>;
    patterns: string[];
    intensity: number;              // 1-10
    summary: string;
  };
  warnings?: string[];
  error?: string;
  fallbackUsed?: SourceId;          // if Tavily was used instead of failed Apify
}

export interface PlannedAgent {
  id: string;                       // unique within run
  agentDefId: string;               // ref to catalog entry, or "custom"
  name: string;
  emoji: string;
  sourceId: SourceId;
  query: string;
  focus: string;
  sourceParamsOverride?: Record<string, unknown>;
  status: AgentRunStatus;
  result?: AgentRunResult;
  addedAt: string;                  // ISO, for sorting post-run additions
}

export interface ResearchRun {
  id: string;
  projectId: string;
  topic: string;
  context?: string;
  mode: "quick" | "deep";
  status: "draft" | "running" | "done" | "failed" | "partial";
  agents: PlannedAgent[];
  report?: ResearchReport;          // existing type, final synthesized report
  estimatedCostUsd: number;
  actualCostUsd?: number;
  estimatedDurationSec?: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  error?: string;
}
```

`ResearchReport` (existing) is extended to carry agent provenance per quote (best effort, without breaking legacy):

```ts
// src/types/index.ts — extended
export interface ResearchProblem {
  // existing fields
  problem: string;
  intensity: number;
  mentions: number;
  evidence: string;
  quote?: string;
  solutions?: string[];
  // NEW (optional, for v2)
  citedAgentIds?: string[];         // agents whose findings contributed
  citedUrls?: string[];             // direct source URLs
}
```

### 6.4 MVP catalog (8 agents, 5 sources)


| ID                     | Source            | Category    | Default query template                                              | Notes                                                          |
| ---------------------- | ----------------- | ----------- | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| `reddit-complaints`    | apify-reddit      | complaints  | `"{topic}" problems OR issues OR frustrated OR broken`              | sort=top, time=year, includeComments=true, maxItems=20         |
| `reddit-discussions`   | apify-reddit      | discussions | `"{topic}" experience OR review OR thoughts`                        | sort=top, time=year, maxItems=15                               |
| `twitter-rants`        | apify-twitter     | complaints  | `"{topic}" (hate OR broken OR frustrated OR awful) -filter:replies` | last 90 days, maxItems=100                                     |
| `twitter-discussions`  | apify-twitter     | discussions | `"{topic}" (experience OR review OR thoughts) -filter:replies`      | last 90 days, maxItems=60                                      |
| `youtube-reviews`      | apify-youtube     | reviews     | `{topic} review OR honest opinion`                                  | maxVideos=10, includeTranscripts=true, includeTopComments=true |
| `hn-discussions`       | hn-algolia        | discussions | `{topic}`                                                           | sort by points, last 2 years, maxItems=20                      |
| `producthunt-launches` | apify-producthunt | comparisons | `{topic}`                                                           | maxItems=15, includeComments=true                              |
| `generic-web`          | tavily            | discussions | `{topic} problems OR complaints site:-reddit.com -twitter.com`      | 10 results, Tavily defaults                                    |


### 6.5 Presets — Quick vs Deep

- **Quick** (1-2 min target, ~$0.10-0.30): 3 agents. Planner picks among most-relevant, caps `maxItems` per agent at 50% of default.
- **Deep** (5-8 min target, ~$0.50-1.50): 6-8 agents. Default `maxItems`. Full synthesis.

The mode affects (a) number of agents Gemini picks, (b) maxItems overrides, (c) synthesis prompt length and depth.

---

## 7. UI / Flow

The research phase has **four screens** (same component, different state), all inside the chat panel's research area (replaces current `DeepResearch` and `ResearchSummary` orchestration).

### 7.1 State 1 — Plan Draft (before run)

Shown after ideation confirms the topic and user clicks "Plan Research":

- Topic recap header.
- **Quick/Deep toggle** (regenerates the plan, with confirmation if user has already edited).
- **Estimate line**: `N agents • ~X-Y min • ~$Z`. Recomputed on every edit.
- **Agent cards** (vertical list, draggable to reorder for aesthetics — not required for MVP):
  - Emoji + name + source label badge
  - Current query (monospace)
  - Focus (1 line)
  - Per-source params summary (e.g. `subreddit: r/ledgerwallet, top, year, 20 items`)
  - Actions: `[edit]` (inline popover), `[remove]`, `[⋮]` (duplicate, change source, view full prompt)
- `+ Add agent from catalog` (modal listing agents not already in plan, grouped by source)
- `+ Add custom agent` (modal: name, emoji, source dropdown, query, focus, advanced params, optional "save to my catalog")
- Footer: `[Cancel]`, `[🚀 Run research →]`

### 7.2 State 2 — Running

- Overall progress bar with elapsed / estimated remaining
- Per-agent row:
  - Status icon: `⏸ queued`, `⏳ running`, `✓ done`, `✗ error`
  - Agent name + source
  - Partial result counter (e.g. "32 threads fetched")
  - `[view partial]` when done (read-only agent result inspector)
- `[← Go back to workspace]` — navigation is safe; run continues server-side
- `[⛔ Cancel run]` — stops queued and running agents; done agents keep their results (status becomes `partial`)
- Client polls `/api/research/run/[runId]` every 2s (exponential backoff if no change for 10s, max 10s interval)

### 7.3 State 3 — Done

- Existing `ResearchSummary` component reused as-is for the synthesis output.
- New **post-run actions bar** above the summary:
  - `[View full report]` — opens the Research Report section in the document panel
  - `[Re-run an agent ▾]` — dropdown of all agents; selecting one opens an edit modal (state 4b)
  - `[+ Add agent]` — opens the add-agent modal (state 4a)
- If `status === "partial"` (some agents errored), a warning banner with details per failed agent.

### 7.4 State 4 — Custom / Re-run modals

- **Add custom agent modal**: fields as listed in 7.1 "add custom agent". Submit → `POST /api/research/run` with `action: "add-agent"` → new agent appended to the run, status `pending`, transitions to State 2 with just that agent running.
- **Re-run agent modal**: pre-filled with current agent's query/focus/overrides. Two run modes:
  - **Keep previous results** (default): append new items to existing `PlannedAgent.result.items`, deduplicate by URL.
  - **Replace**: clear the agent's previous `result` and re-fetch from scratch.
  After the agent completes, the synthesizer re-runs on all current `AgentRunResult`s and the `ResearchReport` is updated.

### 7.5 Integration with existing phase transition

- **Ideation → Research**: today's "Plan Research" button already exists; it now opens the Plan Draft (State 1) instead of launching immediately.
- **Research → Solution**: unchanged. Click on a problem in `ResearchSummary` still sets `selectedProblem` and moves phase to `solution`.
- If a project has multiple `researchRuns`, the "latest done" run is the one used as input to the solution phase. A secondary UI (later) could let users pick which run to feed into solution.

---

## 8. Data & Persistence

### 8.1 Storage matrix


| Data                           | Where                                                  | Lifecycle               |
| ------------------------------ | ------------------------------------------------------ | ----------------------- |
| Runs in progress + partials    | Disk: `./.runs/[runId].json` (gitignored)              | Cleaned after 24h idle  |
| Final reports                  | localStorage (via Zustand `researchRuns[]` on project) | Forever (with project)  |
| Static catalog                 | `src/lib/research/catalog.ts`                          | Versioned with code     |
| User custom agents             | localStorage: `userAgentCatalog` in store              | Forever                 |
| API keys (Apify/Gemini/Tavily) | `.env.local` server-side                               | Never exposed to client |


### 8.2 Run-store (filesystem helper)

```ts
// src/lib/research/run-store.ts
export function writeRun(run: ResearchRun): Promise<void>;
export function readRun(runId: string): Promise<ResearchRun | null>;
export function listRuns(projectId?: string): Promise<ResearchRun[]>;
export function deleteRun(runId: string): Promise<void>;
export function cleanupStaleRuns(maxAgeMs: number): Promise<number>; // called on app boot
```

Implementation: atomic write via temp-file + rename; lock via a `.lock` sibling file to prevent concurrent writes on the same run (polling doesn't write, only the orchestrator does).

### 8.3 Zustand store additions

New slice on top of existing store, not a refactor:

```ts
// Project gets:
researchRuns: ResearchRun[];         // ordered by createdAt DESC
// Store-level additions:
userAgentCatalog: AgentDefinition[]; // user-saved custom agents

// New actions:
createResearchRun(plan: ResearchRun): string;       // returns runId, persists to store
updateResearchRun(runId: string, patch: Partial<ResearchRun>): void;
completeResearchRun(runId: string, report: ResearchReport): void;
getLatestRun(projectId: string): ResearchRun | null;
addUserAgent(def: AgentDefinition): void;
removeUserAgent(id: string): void;
getAllAgents(): AgentDefinition[]; // catalog + userAgentCatalog
```

The existing `researchReport` field on `Project` stays but is considered deprecated; it's populated from `researchRuns[latest].report` on write for backward compat with the solution phase which reads it.

### 8.4 Backward compatibility for legacy projects

On project load, if `project.researchReport` is set but `project.researchRuns` is empty/undefined:

```ts
project.researchRuns = [{
  id: `legacy-${project.id}`,
  projectId: project.id,
  topic: project.name,
  mode: "deep",
  status: "done",
  agents: [],                        // unknown, legacy
  report: project.researchReport,
  estimatedCostUsd: 0,
  createdAt: project.researchReport.completedAt || project.createdAt,
  completedAt: project.researchReport.completedAt,
}];
```

Legacy runs display read-only in the UI; `[Re-run]` and `[+ Add agent]` are disabled with a tooltip "Legacy run — please create a new research run to iterate."

---

## 9. API Routes (detailed)

### 9.1 `POST /api/research/plan`

**Request:**

```ts
{
  projectId: string;
  topic: string;
  context?: string;   // from ideation conversation
  mode: "quick" | "deep";
}
```

**Response:**

```ts
{
  run: ResearchRun;   // status: "draft", agents with queries/focus filled, cost estimated
}
```

**Process:**

1. Load `AGENT_CATALOG` + `userAgentCatalog` (from request body or sessionless for MVP — user catalog passed client-side).
2. Build prompt for Gemini: topic, context, mode, available agents list (id, description, category, sourceId).
3. Gemini returns JSON: `{ selected: [{ agentDefId, query, focus, sourceParamsOverride? }] }`.
4. Validate each `agentDefId` against catalog; unknown → map to `generic-web` and log warning.
5. Estimate cost via `cost-estimator.ts` (sums per-agent estimates).
6. Write run to filesystem (status `draft`).
7. Return the `ResearchRun` to the client.

### 9.2 `POST /api/research/run`

Action dispatcher:

```ts
{
  action: "start" | "rerun-agent" | "add-agent" | "cancel";
  runId: string;
  payload?: {
    // for "start": the (possibly edited) run returned by /plan
    run?: ResearchRun;
    // for "rerun-agent":
    agentId?: string;
    overrides?: Partial<PlannedAgent>;
    keepPrevious?: boolean;
    // for "add-agent":
    agent?: Omit<PlannedAgent, "status" | "result">;
  };
}
```

**Response:**

```ts
{ runId: string; accepted: true; }
```

**Process** (for `start`):

1. Save the (possibly edited) plan to disk with `status: "running"`.
2. Spawn orchestration in background (Next.js `waitUntil` or a `setImmediate` + fire-and-forget).
3. Return `{ accepted: true }` immediately. Client polls for progress.

**Process** (for `rerun-agent`):

1. Load run, mark agent status `pending`, clear `result` if `keepPrevious=false`.
2. Re-spawn single-agent orchestration for that agent.
3. On completion, re-run synthesizer on all done agents, update `run.report`.

**Process** (for `add-agent`):

1. Append new `PlannedAgent` to run, status `pending`.
2. Spawn single-agent orchestration.
3. On completion, re-run synthesizer.

**Process** (for `cancel`):

1. Set run status to `cancelled`; emit AbortSignal to in-flight fetches.
2. Currently-running agents may still finish their partial; `pending` agents become `skipped`.

### 9.3 `GET /api/research/run/[runId]`

**Response:**

```ts
ResearchRun // full object, same as stored on disk
```

For polling. Can return `304 Not Modified` if we track an ETag on `run.updatedAt` (optional optimization).

### 9.4 Orchestrator internals

Pseudocode:

```ts
async function runPlan(run: ResearchRun) {
  run.status = "running";
  run.startedAt = now();
  await writeRun(run);

  const promises = run.agents.map(async (agent) => {
    try {
      agent.status = "running";
      await writeRun(run);

      const source = getSource(agent.sourceId);
      let result = await source.fetch({ query: agent.query, ...agent.sourceParamsOverride });

      if (source.id !== "tavily" && result.items.length < MIN_ITEMS_THRESHOLD) {
        // automatic fallback to Tavily on the same-domain query
        const fallback = await getSource("tavily").fetch(tavilyFallbackParams(agent));
        if (fallback.items.length > result.items.length) {
          result = fallback;
          agent.result = { ..., fallbackUsed: "tavily" };
        }
      }

      const analysis = await analyzeAgent(agent, result);   // Gemini per-agent analysis
      agent.result = { ...result, analysis };
      agent.status = "done";
    } catch (err) {
      agent.status = "error";
      agent.result = { error: err.message };
    }
    await writeRun(run);
  });

  await Promise.all(promises);

  const successCount = run.agents.filter(a => a.status === "done").length;
  if (successCount === 0) {
    run.status = "failed";
  } else if (successCount < run.agents.length) {
    run.status = "partial";
    run.report = await synthesize(run);    // synthesize with whatever succeeded
  } else {
    run.status = "done";
    run.report = await synthesize(run);
  }
  run.completedAt = now();
  run.actualCostUsd = sumActualCosts(run);
  await writeRun(run);
}
```

Errors are contained per agent; a single agent failure never breaks the whole run. Status semantics:

- `done` — all agents completed successfully.
- `partial` — at least one agent completed, at least one failed/errored; synthesis runs on what succeeded.
- `failed` — zero agents produced usable results; no synthesis; user sees an error screen with per-agent reasons and can retry.
- `cancelled` — user cancelled; similar to `partial` if some agents were done, else similar to `failed`.

---

## 10. Apify Integration Notes

### 10.1 Client wrapper

```ts
// src/lib/research/sources/apify-client.ts
export class ApifyClient {
  constructor(private apiKey: string) {}

  async runActor(actorId: string, input: object, opts: {
    timeoutMs?: number;
    pollIntervalMs?: number;
    signal?: AbortSignal;
  }): Promise<ApifyRunResult>;
}
```

Uses Apify's async-run API:

1. `POST https://api.apify.com/v2/acts/{actorId}/runs` → `{ data: { id, ... } }`
2. Poll `GET https://api.apify.com/v2/actor-runs/{runId}` until `status === "SUCCEEDED"` or `FAILED`
3. `GET https://api.apify.com/v2/actor-runs/{runId}/dataset/items` → results
4. Extract cost from `runInfo.stats.computeUnits * costPerCU` (Apify returns compute usage).

Poll interval: starts at 2s, widens to 5s then 10s if no change. Total timeout configurable per source (default 3 min quick, 10 min deep).

### 10.2 Actor choices (initial, choose popular/rented/free)


| Source            | Actor hint (final choice during implementation)                            | Cost indicator            |
| ----------------- | -------------------------------------------------------------------------- | ------------------------- |
| apify-reddit      | Popular Reddit search scraper (e.g. `trudax/reddit-scraper` or equivalent) | ~$0.02-0.10 per agent run |
| apify-twitter     | `apidojo/tweet-scraper` or similar                                         | ~$0.05-0.15 per agent run |
| apify-youtube     | Youtube scraper with transcripts + comments                                | ~$0.05-0.20 per agent run |
| apify-producthunt | Product Hunt search scraper                                                | ~$0.05-0.10 per agent run |


Exact actor IDs are to be finalized at the top of implementation (Milestone 1); each is isolated behind a single source module so swapping is local.

### 10.3 Robustness

- Each actor invocation has a hard timeout (default 3 min / 10 min per mode).
- On actor `FAILED` or parsing error, the orchestrator fallbacks to Tavily with an equivalent `site:` query when it makes sense (Reddit → `site:reddit.com`, PH → `site:producthunt.com`, etc.).
- `fallbackUsed` is recorded on the result so the UI can show "Fell back to Tavily" badge.

---

## 11. Testing Strategy

### 11.1 Unit tests (must for MVP)

- `sources/*.ts` — each source has fixtures (real anonymized JSON from a past real run) + tests for: item mapping, cost extraction, warning propagation, error cases.
- `planner.ts` — given a topic + catalog, Gemini mock returns various JSON shapes; verify validation and unknown-agent fallback.
- `orchestrator.ts` — given a plan + mocked sources, verify: parallel execution, per-agent isolation, Tavily fallback, partial completion on abort.
- `synthesizer.ts` — given a set of agent results, Gemini mock returns a report; verify traceable citations (each `topProblems[].citedAgentIds` references existing agents).
- `cost-estimator.ts` — given a plan, returns deterministic estimate.

### 11.2 Integration tests (minimum one per route)

- `/api/research/plan` — end-to-end with Gemini mock: POST returns a valid `ResearchRun` draft.
- `/api/research/run` — POST `start` then GET `/api/research/run/[runId]` until done, with all sources mocked.
- Re-run and add-agent paths have one integration test each.

### 11.3 E2E (optional, not blocking MVP)

1 Playwright scenario: create project → go to research phase → edit plan → run → see summary.

### 11.4 CI

Not in MVP scope (tool is internal). An `npm test` script locally is enough (the project uses npm, per the existing `package-lock.json`).

---

## 12. Risks & Mitigations


| Risk                                                          | Severity   | Mitigation                                                                                                                                                            |
| ------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apify actor DOM breaks without warning                        | High       | Fixtures to detect parser drift quickly; automatic Tavily fallback on empty results; clear per-agent error in UI; `warnings[]` surfaced to user.                      |
| Apify costs spike unexpectedly                                | Medium     | Pre-run cost estimate shown; hard `maxItems` cap per agent; warning banner if estimate > $2 before running.                                                           |
| Run longer than 10 min (deep mode + slow actor)               | Medium     | Per-agent timeout + graceful degradation (status `partial` rather than `failed`); user can re-run only the failed agents.                                             |
| Next.js background run killed by Vercel timeout (if deployed) | Medium     | Internal tool → self-hosted or long-running Next.js process OK. If Vercel: runs will need a proper worker queue (out of MVP scope). Documented as a known limitation. |
| Gemini returns invalid JSON for plan                          | Low-Medium | Strict validation + retry with "reply strict JSON only"; fallback to a minimal plan of 3 standard agents if all retries fail.                                         |
| Breaking change for legacy projects                           | High       | Legacy-run wrapper (section 8.4); read-only mode for legacy; no destructive migration.                                                                                |
| Source parsers inconsistent (different fields per actor)      | Medium     | Uniform `SourceItem` type; each parser tested with real fixture; missing fields tolerated (optional).                                                                 |
| Plan editor complexity / UX debt                              | Medium     | State 1 is the most complex screen; prototype-first in the relevant PR, iterate based on internal use.                                                                |


---

## 13. Milestones

### Milestone 1 — Foundation (4-5 days)

**Goal:** End-to-end flow for one source, with new architecture in place.

- Types & store additions (`ResearchRun`, `PlannedAgent`, `AgentDefinition`, `researchRuns[]`).
- `src/lib/research/` scaffolding (catalog, sources/types, orchestrator skeleton, run-store).
- `ApifyClient` with polling + timeout + abort.
- `apify-reddit.ts` source module with fixtures and tests.
- `tavily.ts` refactored into `SourceModule` shape.
- `/api/research/plan` (new) — generates draft plan using catalog.
- `/api/research/run` + `/api/research/run/[runId]` with just Reddit + Tavily agents.
- Minimal plan runner; no editor UI yet (run with hardcoded client UI).
- Legacy back-compat wrapper on project load.
- Add `.runs/` and `.env.local` (if missing) to `.gitignore` in the repo root when the project is git-initialized.

**Exit criteria:** a user can start a new research on a project; it runs 2 Reddit agents and 1 Tavily agent; results are persisted; output is comparable-or-better than current `/api/research/smart` for the same topic.

### Milestone 2 — All sources + Plan Editor UI (6-8 days)

**Goal:** v2 feature-complete minus re-run.

- Implement remaining sources: `apify-twitter`, `apify-youtube`, `apify-producthunt`, `hn-algolia` with fixtures + tests.
- Catalog fully populated (8 agents).
- `research-plan-editor.tsx` component (State 1), integrated into chat panel.
- `research-running.tsx` component (State 2) with polling.
- Quick/Deep toggle with plan regeneration flow.
- Cost estimator surfaced in UI (live update on edit).
- Tavily automatic fallback when an Apify actor returns empty/errors.
- Existing `DeepResearch` component removed or redirected.
- Delete old routes: `/api/research/route.ts`, `/api/research/smart/route.ts`, `/api/research/deep/route.ts`, `/api/research/plan/route.ts` (old).

**Exit criteria:** users can plan + run full research across 5 sources from the UI; the ancient research code path is deleted; legacy projects still open.

### Milestone 3 — Re-run, custom agents, polish (4-5 days)

**Goal:** full iteration support + user catalog + polish.

- `agent-custom-form.tsx` (State 4) — add/edit custom agent modal.
- Re-run agent flow (keep/replace modes) with synthesizer re-run.
- Add-agent-to-run flow post-completion.
- User catalog (`userAgentCatalog`) persistence and "save to my catalog" option.
- Error/warning banners, fallback badges in State 3.
- Cleanup cron for `.runs/*.json` (24h TTL).
- Test coverage check: unit tests on `lib/research/` reach 70%+ line coverage.
- Smoke-test E2E scenario (optional).

**Exit criteria:** v2 feature-complete, all Section 4 success criteria met.

---

## 14. Open Questions (decided by default, flag for re-decision)

- **Q1. Visual mockups?** User skipped offer to see real visual mockups. ASCII wireframes taken as sufficient. → Re-decide if plan editor layout becomes contentious during implementation.
- **Q2. Third custom-agent approach (conversational)?** Deferred to v3. If during v2 usage we feel the plan editor is too rigid, reconsider.
- **Q3. Exact Apify actor IDs?** User chose "take the most popular/profitable, you pick". Finalize at the top of Milestone 1 implementation; document chosen actor IDs in `sources/*.ts` headers.
- **Q4. Git repository status.** Workspace is not a git repo. Spec is written to disk but not committed. User can `git init && git add docs/ && git commit -m "spec: research v2"` when ready.
- **Q5. Minimum Node/Next version for background tasks?** Assume Next.js 16 locally (current package), validate `waitUntil` behavior during Milestone 1.

