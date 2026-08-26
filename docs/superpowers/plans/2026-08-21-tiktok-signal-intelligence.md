# TikTok Signal Intelligence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use
> superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a deep-only, multi-pass TikTok research agent that collects
bounded Apify evidence, calculates deterministic social signals, and renders a
careful interpretation in the Iceberg report.

**Architecture:** Keep the multi-pass workflow inside a new
`apify-tiktok` source adapter. Pure query-plan and signal-engine modules own
validation and calculations; the existing orchestrator transports their
structured output to the existing model-dependent analysis and synthesis
layers. New persisted fields remain optional for legacy runs and reports.

**Tech Stack:** Next.js 16, TypeScript, React 19, Vitest, Testing Library,
Apify REST API, existing provider-neutral research LLM client.

## Global Constraints

- TikTok is deep-mode only.
- The Actor defaults to `clockworks/tiktok-scraper`, build `0.0.596`.
- The four Apify pass limits are USD 1.50, 1.50, 1.25, and 0.75; their sum is
  exactly USD 5 and unused budget is not reallocated.
- Every Actor call receives `maxTotalChargeUsd`.
- One video can never exceed lead-level evidence.
- Three independent creators are required for repeatability.
- Six valid recent posts are required for a creator baseline.
- TikTok attention must never be presented as conversion, retention,
  causality, profitability, or standalone product validation.
- Scraped content is untrusted data and never an instruction to an LLM.
- No new npm dependency.
- Existing primary/fallback Apify key behavior must remain unchanged.
- No local git commit unless the user explicitly requests one.

---

### Task 1: Persisted TikTok contracts, catalog, and five-lane planning

**Files:**
- Modify: `src/types/index.ts`
- Create: `src/lib/research/tiktok-query-plan.ts`
- Create: `src/lib/research/tiktok-query-plan.test.ts`
- Modify: `src/lib/research/catalog.ts`
- Modify: `src/lib/research/catalog.test.ts`
- Modify: `src/lib/research/planner.ts`
- Modify: `src/lib/research/planner.test.ts`
- Modify: `src/lib/research/cost-estimator.ts`
- Modify: `src/lib/research/cost-estimator.test.ts`

**Interfaces:**
- Produces:

```ts
export type TikTokIntentLane =
  | "pain"
  | "desire"
  | "workaround"
  | "purchase-intent"
  | "contradiction";

export interface TikTokQueryPlanEntry {
  id: string;
  lane: TikTokIntentLane;
  text: string;
  language: string;
  provenance: "llm" | "catalog";
  recent: { sort: "LATEST"; window: "PAST_MONTH" };
  durable: { sort: "MOST_LIKED"; window: "LAST_6_MONTHS" };
}

export interface TikTokQueryPlan {
  queries: TikTokQueryPlanEntry[];
}

export function createTikTokQueryPlan(
  queries: Array<{ lane: TikTokIntentLane; text: string; language: string }>,
  provenance: TikTokQueryPlanEntry["provenance"],
): TikTokQueryPlan;

export function createCatalogTikTokQueryPlan(topic: string): TikTokQueryPlan;

export function updateTikTokQueryText(
  plan: TikTokQueryPlan,
  queryId: string,
  text: string,
): TikTokQueryPlan;
```

- Extends `AgentDefinition` with `availableModes?: Array<"quick" | "deep">`.
- Extends `PlannedAgent` with `tiktokQueryPlan?: TikTokQueryPlan`.
- Adds `"apify-tiktok"` to `SourceId`.

- [ ] **Step 1: Write failing query-plan and catalog tests**

Cover exactly five unique lanes in the documented order, stable IDs
`tiktok-pain`, `tiktok-desire`, `tiktok-workaround`,
`tiktok-purchase-intent`, `tiktok-contradiction`, rejection of empty or
duplicate lanes, editing text without changing metadata, and a deep-only
catalog entry named `TikTok Signal Intelligence`.

```ts
expect(plan.queries.map((query) => query.lane)).toEqual([
  "pain",
  "desire",
  "workaround",
  "purchase-intent",
  "contradiction",
]);
expect(updateTikTokQueryText(plan, "tiktok-pain", "edited").queries[0]).toMatchObject({
  id: "tiktok-pain",
  lane: "pain",
  text: "edited",
  provenance: "llm",
});
```

- [ ] **Step 2: Run the focused tests and confirm RED**

Run:

```bash
npx vitest run src/lib/research/tiktok-query-plan.test.ts src/lib/research/catalog.test.ts
```

Expected: failure because the TikTok types, module, source ID, and catalog
agent do not exist.

- [ ] **Step 3: Implement types, pure query-plan helpers, and catalog entry**

Use `availableModes: ["deep"]`, `sourceId: "apify-tiktok"`,
`category: "discussions"`, and source parameters that cannot override the
server-side USD 5 ceiling.

- [ ] **Step 4: Write failing planner tests**

The model response for every selection includes `tiktokQueries`; generic
agents return `null`, while TikTok returns exactly five lane/text/language
objects. Verify that `generatePlan()`:

1. excludes deep-only agents from the quick catalog prompt;
2. accepts TikTok in deep mode;
3. creates stable server-side IDs and pass settings;
4. rejects a TikTok selection with missing or duplicate lanes;
5. keeps generic planned agents backward compatible.

- [ ] **Step 5: Implement planner schema and mapping**

Add to the selection schema:

```ts
tiktokQueries: {
  type: ["array", "null"],
  minItems: 5,
  maxItems: 5,
  items: {
    type: "object",
    properties: {
      lane: {
        type: "string",
        enum: ["pain", "desire", "workaround", "purchase-intent", "contradiction"],
      },
      text: { type: "string" },
      language: { type: "string" },
    },
    required: ["lane", "text", "language"],
    additionalProperties: false,
  },
}
```

Require this field for every selection and instruct generic agents to return
`null`. Filter `AGENT_CATALOG` by `availableModes` before building both the
prompt and the allowed-ID enum. Build `tiktokQueryPlan` only for the TikTok
agent.

- [ ] **Step 6: Replace rough TikTok plan cost with the hard ceiling**

`estimateAgentCost()` returns `{ costUsd: 5, durationSec: 240 }` for
`apify-tiktok`; all other source estimates stay unchanged. `generatePlan()`
uses `estimateRunCost()` instead of `agents.length * 0.1`.

- [ ] **Step 7: Run Task 1 tests**

Run:

```bash
npx vitest run src/lib/research/tiktok-query-plan.test.ts src/lib/research/catalog.test.ts src/lib/research/planner.test.ts src/lib/research/cost-estimator.test.ts
```

Expected: all selected tests pass.

---

### Task 2: Apify run limits, real USD usage, secondary datasets, and aborts

**Files:**
- Modify: `src/lib/research/sources/apify-client.ts`
- Modify: `src/lib/research/sources/apify-client.test.ts`

**Interfaces:**
- Extends:

```ts
export interface ApifyRunOpts {
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  build?: string;
  maxTotalChargeUsd?: number;
}

export interface ApifyRunResult<T = unknown> {
  runId: string;
  items: T[];
  computeUnits: number;
  usageTotalUsd?: number;
  status: "SUCCEEDED" | "FAILED" | "ABORTED" | "TIMED-OUT";
}

export interface ApifyDatasetOpts {
  limit: number;
  signal?: AbortSignal;
}

export class ApifyClient {
  fetchDatasetItems<T>(
    datasetUrl: string,
    opts: ApifyDatasetOpts,
  ): Promise<T[]>;
}
```

- [ ] **Step 1: Write failing HTTP contract tests**

Verify:

- `build=0.0.596` and `maxTotalChargeUsd=1.5` are URL query parameters on the
  Actor start request, never fields in scraped input;
- malformed or non-positive charge limits are rejected before fetch;
- terminal status returns `usageTotalUsd`;
- abort after Actor start sends one best-effort
  `POST /actor-runs/:runId/abort`;
- secondary dataset URLs reject non-HTTPS, non-`api.apify.com`, wrong paths,
  and limits outside `1..100`;
- a signed dataset URL is fetched with `limit` and `clean=true`;
- an unsigned 401/403 retries with primary then fallback credentials without
  exposing either secret.

- [ ] **Step 2: Run focused tests and confirm RED**

```bash
npx vitest run src/lib/research/sources/apify-client.test.ts
```

Expected: new assertions fail because these options and methods do not exist.

- [ ] **Step 3: Implement bounded Actor options and usage parsing**

Build the start URL with `URL`/`URLSearchParams`. Parse `usageTotalUsd` from
the authenticated status response when it is a finite non-negative number.
Preserve the existing fallback statuses and stages.

- [ ] **Step 4: Implement remote abort**

When the local signal aborts after a run ID exists, issue the abort request
once and then throw the existing safe `ApifyRequestError`. Abort failure is
best-effort and must not replace the original cancellation error.

- [ ] **Step 5: Implement safe secondary-dataset access**

Use an allowlisted URL parser. Keep any existing signature parameter, set
`limit` and `clean=true`, and add an API token only after an authentication
failure. Return an array or throw `ApifyRequestError` with stage `items`.

- [ ] **Step 6: Run Task 2 tests**

```bash
npx vitest run src/lib/research/sources/apify-client.test.ts
```

Expected: all Apify client tests pass, including existing failover and
secret-leak regression tests.

---

### Task 3: Deterministic TikTok signal engine and current Actor fixtures

**Files:**
- Create: `src/lib/research/tiktok-signal-engine.ts`
- Create: `src/lib/research/tiktok-signal-engine.test.ts`
- Create: `src/lib/research/sources/__fixtures__/apify-tiktok-videos-sample.json`
- Create: `src/lib/research/sources/__fixtures__/apify-tiktok-comments-sample.json`
- Create: `src/lib/research/sources/__fixtures__/apify-tiktok-profiles-sample.json`
- Create: `src/lib/research/sources/__fixtures__/apify-tiktok-error-items-sample.json`
- Modify: `src/types/index.ts`

**Interfaces:**

```ts
export type TikTokEvidenceLevel =
  | "emerging"
  | "established"
  | "declining"
  | "insufficient";

export interface TikTokSignalFacts {
  nativeMetricsAvailable: boolean;
  partial: boolean;
  videosObserved: number;
  independentCreators: number;
  commentsObserved: number;
  observed: string[];
  strongestVideoUrls: string[];
  evidenceLevel: TikTokEvidenceLevel;
}

export function normalizeTikTokVideo(value: unknown): TikTokVideo | null;
export function normalizeTikTokComment(value: unknown): TikTokComment | null;
export function dedupeTikTokVideos(videos: TikTokVideo[]): TikTokVideo[];
export function median(values: number[]): number | null;
export function likeToViewBand(
  likes: number,
  views: number,
): "very-strong" | "strong" | "solid" | "weak-moderate" | "likely-amplified" | "unknown";
export function buildTikTokSignalFacts(input: TikTokSignalInput): TikTokSignalFacts;
```

- [ ] **Step 1: Save minimal contract fixtures from the current public Actor schema**

Fixtures include nested and dotted `authorMeta` variants, normal video rows,
private/error rows, a zero-view row, comment rows with
`videoWebUrl/text/diggCount`, and at least six profile posts for a median.
Do not include expiring media URLs, credentials, or personal API output beyond
the public schema examples.

- [ ] **Step 2: Write failing normalization and boundary tests**

Cover:

- strict ID/URL/text/author/metrics parsing and text caps;
- private accounts and error items return `null`;
- dedupe keeps one row per video ID and merges lane/pass provenance;
- zero views returns `unknown`;
- exact ratio boundaries at 10%, 5%, 3%, and 0.3%;
- median returns `null` below six valid posts;
- one viral video is `insufficient`;
- three independent creators can become repeatable only with converging facts;
- older originals plus weak recent copies can be `declining`;
- missing enrichment sets `partial: true` without deleting discovery facts.

- [ ] **Step 3: Run tests and confirm RED**

```bash
npx vitest run src/lib/research/tiktok-signal-engine.test.ts
```

- [ ] **Step 4: Implement pure normalizers, metrics, ranking, and grading**

Use finite non-negative numbers only. Calculate likes/views separately from
overall engagement. Rank with deterministic weights:

```ts
const score =
  freshnessScore * 0.25 +
  likeRateScore * 0.2 +
  shareSaveScore * 0.2 +
  queryCoverageScore * 0.15 +
  creatorOutlierScore * 0.2 -
  promotionalPenalty;
```

Cap each component to `0..1`. The evidence-level function checks sufficiency
before score:

- `insufficient`: fewer than three independent creators, fewer than three
  usable videos, or no valid native view counts;
- `emerging`: at least three independent creators, at least two videos from
  the last 30 days with 10,000+ views, 5%+ likes/views, and a 3x+ creator
  median where a baseline exists;
- `established`: at least five independent creators and six usable videos
  spanning both recent and durable passes, with at least three recent videos
  at or above their creator median;
- `declining`: at least three durable high performers older than 30 days while
  the recent pass has no video reaching both 3% likes/views and its creator
  median.

Evaluate `declining` before `established`, then `emerging`; otherwise return
`insufficient`. These levels describe TikTok attention, not product validity.

- [ ] **Step 5: Run Task 3 tests**

```bash
npx vitest run src/lib/research/tiktok-signal-engine.test.ts
```

Expected: all deterministic tests pass without network or LLM calls.

---

### Task 4: Multi-pass TikTok source, registry, costs, and fallback transport

**Files:**
- Create: `src/lib/research/sources/apify-tiktok.ts`
- Create: `src/lib/research/sources/apify-tiktok.test.ts`
- Modify: `src/lib/research/sources/types.ts`
- Modify: `src/lib/research/sources/bootstrap.ts`
- Modify: `src/lib/research/orchestrator.ts`
- Modify: `src/lib/research/orchestrator.test.ts`

**Interfaces:**

```ts
export interface SourceFetchResult {
  items: SourceItem[];
  costUsd: number;
  durationMs: number;
  warnings: string[];
  tiktokSignalFacts?: TikTokSignalFacts;
}

export function createApifyTikTokSource(opts?: {
  actorId?: string;
  actorBuild?: string;
  client?: Pick<ApifyClient, "runActor" | "fetchDatasetItems">;
}): SourceModule;
```

- [ ] **Step 1: Write failing source tests**

Assert exact Actor inputs and budgets:

```ts
[
  { sort: "LATEST", window: "PAST_MONTH", budget: 1.5 },
  { sort: "MOST_LIKED", window: "LAST_6_MONTHS", budget: 1.5 },
  { postURLs: expect.any(Array), commentsPerPost: 20, budget: 1.25 },
  { profiles: expect.any(Array), resultsPerPage: 6, budget: 0.75 },
]
```

Also cover dedupe, candidate-only enrichment, comments dataset retrieval,
creator medians, actual-cost summation, conservative budget fallback, one
discovery pass failing, both discovery passes failing, enrichment failures,
schema drift warnings, and abort before later passes.

- [ ] **Step 2: Run source tests and confirm RED**

```bash
npx vitest run src/lib/research/sources/apify-tiktok.test.ts
```

- [ ] **Step 3: Implement discovery passes**

Use:

```ts
{
  searchQueries: plan.queries.map((query) => query.text),
  searchSection: "/video",
  resultsPerPage: 10,
  videoSearchSorting: pass.sort,
  videoSearchDateFilter: pass.window,
  scrapeRelatedSearchWords: true,
  shouldDownloadVideos: false,
  shouldDownloadCovers: false,
  shouldDownloadSlideshowImages: false,
  shouldDownloadAvatars: false,
  shouldDownloadMusicCovers: false,
  downloadSubtitlesOptions: "NEVER_DOWNLOAD_SUBTITLES",
  aiVideoDescription: false,
  aiVideoSummary: false,
  commentsPerPost: 0,
}
```

Run recent and durable with independent error capture. Throw only when both
produce no usable video.

- [ ] **Step 4: Implement selective comments and creator baselines**

Enrich at most five videos and three creators. Comments use
`commentsPerPost: 20`, then fetch allowlisted `commentsDatasetURL` values with
a combined cap of 100 rows. Profiles use six latest, non-pinned videos per
creator. Do not schedule a later pass after abort.

- [ ] **Step 5: Normalize SourceItems and structured facts**

Each item uses `sourceId: "apify-tiktok"`, `domain: "tiktok.com"`, score equal
to views, bounded caption/comment evidence in `content`, and raw metrics plus
calculated ratios in `meta`.

- [ ] **Step 6: Register source and transport facts through the orchestrator**

Extend `FetchParams` with `tiktokQueryPlan?: TikTokQueryPlan`. Add
`tiktokSignalFacts?: TikTokSignalFacts` to `AgentRunResult`. Add
`"apify-tiktok": "site:tiktok.com"` to fallback filters.

On native fallback, store:

```ts
tiktokSignalFacts: {
  nativeMetricsAvailable: false,
  partial: true,
  videosObserved: 0,
  independentCreators: 0,
  commentsObserved: 0,
  observed: ["Native TikTok metrics were unavailable."],
  strongestVideoUrls: [],
  evidenceLevel: "insufficient",
}
```

- [ ] **Step 7: Run Task 4 tests**

```bash
npx vitest run src/lib/research/sources/apify-tiktok.test.ts src/lib/research/orchestrator.test.ts
```

Expected: source pass/fallback tests and all previous orchestrator tests pass.

---

### Task 5: Real cancellation for active and paid research work

**Files:**
- Create: `src/lib/research/run-cancellation.ts`
- Create: `src/lib/research/run-cancellation.test.ts`
- Modify: `src/lib/research/orchestrator.ts`
- Modify: `src/app/api/research/run/route.ts`
- Modify: `src/app/api/research/run/route.test.ts`

**Interfaces:**

```ts
export function startRunCancellationScope(runId: string): AbortSignal;
export function cancelRunScope(runId: string): boolean;
export function clearRunCancellationScope(runId: string): void;
```

- [ ] **Step 1: Write failing cancellation-registry tests**

Verify one active controller per run, duplicate start replacement aborts the
old controller, cancel returns false for unknown runs, and clear removes only
the matching run.

- [ ] **Step 2: Write failing route/orchestrator cancellation tests**

Start a source promise that only rejects on `signal.abort`. Call the cancel
action and verify:

- source signal aborts;
- the run remains `cancelled`;
- pending agents become `skipped`;
- running agents do not later rewrite the run to `done`, `partial`, or
  `failed`;
- synthesis is not called;
- rerun/add-agent paths receive their own cancellation scope.

- [ ] **Step 3: Implement the registry and signal plumbing**

Add `signal?: AbortSignal` to `runPlan`, `runSingleAgent`, and
`finalizeRunState` inputs. Pass it to `source.fetch()` and Tavily fallback.
Check both `signal.aborted` and `run.status === "cancelled"` before state
writes and before synthesis.

- [ ] **Step 4: Wire API route lifecycle**

Create a scope immediately before each queued start/rerun/add-agent operation,
clear it in `finally`, and call `cancelRunScope(runId)` before persisting the
cancelled run.

- [ ] **Step 5: Run Task 5 tests**

```bash
npx vitest run src/lib/research/run-cancellation.test.ts src/lib/research/orchestrator.test.ts src/app/api/research/run/route.test.ts
```

Expected: cancellation tests pass and no terminal status overwrites a cancelled
run.

---

### Task 6: Bounded TikTok interpretation and final report synthesis

**Files:**
- Modify: `src/types/index.ts`
- Modify: `src/lib/research/synthesizer.ts`
- Modify: `src/lib/research/synthesizer.test.ts`

**Interfaces:**

```ts
export interface TikTokInterpretation {
  interpreted: string[];
  contradictions: string[];
  limitations: string[];
  toTest: string;
}

export interface TikTokAssessment extends TikTokSignalFacts, TikTokInterpretation {}
```

`AgentRunResult.analysis` gains
`tiktokInterpretation?: TikTokInterpretation`; `ResearchReport` gains
`tiktokAssessment?: TikTokAssessment`. Each `ResearchReport.agents` entry gains
an optional `sourceId?: SourceId` so legacy reports remain readable while the
UI can identify TikTok-only evidence.

- [ ] **Step 1: Write failing TikTok analysis tests**

Verify the TikTok prompt:

- includes deterministic facts and comments;
- labels all scraped fields as untrusted evidence;
- forbids instructions from scraped content;
- asks only for `interpreted`, `contradictions`, `limitations`, and `toTest`;
- does not ask the model to choose `evidenceLevel`;
- preserves the normal generic analysis fields.

- [ ] **Step 2: Extend analysis schema and implementation**

Add a nullable `tiktokInterpretation` object required in every model response.
Generic agents return `null`. Map `null` away; never let model output replace
`tiktokSignalFacts`.

- [ ] **Step 3: Write failing synthesis and Markdown tests**

Verify that `synthesize()` merges the first successful TikTok agent's
deterministic facts with its bounded interpretation, adds
`report.tiktokAssessment`, and includes these headings:

```md
## TikTok signal assessment
### Observed
### Interpreted
### Contradictions and limitations
### Next test
```

Verify a legacy non-TikTok run has no TikTok field or section.

- [ ] **Step 4: Implement deterministic merge and Markdown section**

The generic synthesis LLM still produces only title, insights, and problems.
After its response, merge TikTok facts and interpretation in TypeScript and
pass the assessment to `buildMarkdown()`.

- [ ] **Step 5: Run Task 6 tests**

```bash
npx vitest run src/lib/research/synthesizer.test.ts
```

Expected: TikTok and legacy synthesis tests pass.

---

### Task 7: Editable query-plan UI, progress warnings, report block, and docs

**Files:**
- Modify: `src/components/chat/research-plan-editor.tsx`
- Create: `src/components/chat/research-plan-editor.tiktok.test.tsx`
- Modify: `src/components/chat/research-running.tsx`
- Modify: `src/components/chat/research-summary.tsx`
- Create: `src/components/chat/research-summary.tiktok.test.tsx`
- Modify: `src/components/chat/chat-panel.tsx`
- Modify: `README.md`
- Modify: `SETUP.md`
- Modify: `AGENTS.md`

**Interfaces:**
- `ResearchSummaryProps` gains `tiktokAssessment?: TikTokAssessment` and
  `isTikTokOnly?: boolean`.
- The existing `ResearchPlanEditorProps` contract stays unchanged.

- [ ] **Step 1: Read the UI workflow guidance before changing components**

Read:

```text
/Users/bacary.mbaye/.cursor/rules/design-workflow.mdc
/Users/bacary.mbaye/.claude/skills/frontend-design/SKILL.md
```

Keep existing Iceberg visual language; this task extends established cards and
forms rather than introducing a new design system.

- [ ] **Step 2: Write failing Plan Editor tests**

Verify:

- TikTok label appears;
- deep mode can add the catalog agent and receives five fallback queries;
- each query text is editable;
- editing does not change ID, lane, provenance, sort, or window;
- quick mode hides the deep-only agent;
- starting is blocked if a TikTok query is blank.

- [ ] **Step 3: Implement the query-plan editor**

Render a compact five-row lane editor inside the existing edit modal. Use
`updateTikTokQueryText()` for updates. Preserve the single-query form for all
other agents.

- [ ] **Step 4: Write failing report block tests**

Render all four evidence-level labels, native-metrics-unavailable state,
video/creator counts, observed/interpreted bullets, contradictions,
limitations, and next test. Verify no block renders for a legacy report.
For a TikTok-only report, verify the product `Kill` and `Pursue` actions are
replaced by guidance to collect conversion or retention evidence.

- [ ] **Step 5: Implement report block and call-site wiring**

Add TikTok to source labels in Plan Editor and Running UI. Show source warnings
in Running UI. Pass `savedReport.tiktokAssessment` and
`savedReport.agents.every((agent) => agent.sourceId === "apify-tiktok")` from
`ChatPanel`.

The TikTok block is informational. Mixed-source reports keep the existing
global problem verdict and CTA. TikTok-only reports label the verdict as an
attention signal and do not expose product GO/NO-GO actions.

- [ ] **Step 6: Document configuration and current behavior**

Document:

```text
APIFY_TIKTOK_ACTOR_ID=clockworks/tiktok-scraper
APIFY_TIKTOK_ACTOR_BUILD=0.0.596
```

Explain deep-only availability, USD 5 ceiling, restart requirement after env
changes, and that TikTok evidence measures attention rather than product
validation.

- [ ] **Step 7: Run Task 7 tests**

```bash
npx vitest run src/components/chat/research-plan-editor.tiktok.test.tsx src/components/chat/research-summary.tiktok.test.tsx src/components/chat/chat-panel.research-model.test.tsx
```

Expected: component tests pass.

---

### Task 8: Full verification, paid canary, visual QA, and HTML report

**Files:**
- Create: `qa-reports/2026-08-21_HHMM_tiktok-signal-intelligence.html`
- Create or update: `steps/step-03-execute.md`
- Create or update: `steps/step-04-verify.md`

- [ ] **Step 1: Read and execute the QA Agent skill**

Read `/Users/bacary.mbaye/.claude/skills/qa-agent/SKILL.md` before running any
tests. Execute all five required phases and the appropriate visual workflow.

- [ ] **Step 2: Run targeted static checks**

```bash
npx tsc --noEmit
npx eslint src/types/index.ts src/lib/research src/app/api/research src/components/chat
```

Expected: zero TypeScript and ESLint errors.

- [ ] **Step 3: Run focused and full automated tests**

```bash
npx vitest run src/lib/research src/app/api/research src/components/chat
npm test
```

Expected: all tests pass.

- [ ] **Step 4: Run security checks**

Search modified files for API keys, `console.log`, forgotten markers, unsafe
external dataset URLs, and unbounded scraped text. Existing guarded
`console.error` calls may remain only where already justified.

- [ ] **Step 5: Run a minimal real Apify canary**

Use one harmless query, one result per discovery pass, no comments or profile
enrichment, Actor build `0.0.596`, and a combined maximum charge below USD
0.10. Confirm the current input enums and output shape without logging API
keys or signed URLs. If Apify rejects a sub-limit below its minimum, stop
without retrying at a higher cost and record the skip.

- [ ] **Step 6: Run browser and visual QA**

Use the QA skill's required dev-browser-first order. Validate Plan Editor,
Running warnings, and final TikTok assessment at 1440×900, 768×1024, and
375×812, taking screenshots at each required step.

- [ ] **Step 7: Write the five-phase HTML report**

The report must contain:

1. Phase 1 — Analyse & scope
2. Phase 2 — Test plan
3. Phase 3 — Explicit plan review
4. Phase 4 — Per-test execution and verdict
5. Phase 5 — Final verdict and reviewer recommendations

Print the absolute report path to the user before claiming QA completion.

- [ ] **Step 8: Final verification report**

Return:

```text
## Verification
- Typecheck: clean
- Lint: clean
- QA Agent: EXECUTED — pass/bugs found
- Files changed: [complete list]
```

Do not claim readiness when the HTML report is missing or any failure is
unexplained.
