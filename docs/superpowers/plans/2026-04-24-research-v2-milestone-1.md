# Research v2 — Milestone 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Set up the v2 infrastructure end-to-end for one Apify source (Reddit) and refactor Tavily into the new `SourceModule` abstraction, with a working `/api/research/plan` + `/api/research/run` pipeline that produces a persisted `ResearchRun`.

**Architecture:** Extract research orchestration into `src/lib/research/`. Abstract external sources behind a `SourceModule` interface. Make agent definitions catalog-driven. Persist runs to the filesystem. Add Vitest for unit tests. Keep the current UI untouched except for a minimal rewiring so we can verify end-to-end.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript 5, Tailwind 4, Zustand, Vitest (new), Apify REST API, Google Gemini API (existing), Tavily API (existing).

**Spec:** `docs/superpowers/specs/2026-04-24-research-v2-catalog-design.md`

---

## Conventions

- Commands run from the project root: `/Users/bacary.mbaye/Documents/iceberg-main`
- All file paths are relative to the project root.
- Every task ends with a commit (skip if git not initialized; see Task 0).
- Tests use Vitest + `describe/it/expect` with `vi.mock()` for mocks.
- Apify actor IDs are **placeholders** (`REDDIT_ACTOR_ID = "trudax/reddit-scraper"`) — the exact IDs are to be confirmed when running the first real test; they can be swapped by changing one env var (`APIFY_REDDIT_ACTOR_ID`).

---

## Task 0: Project setup — git, Vitest, scripts, gitignore

**Files:**
- Create: `.gitignore` (update if exists)
- Create: `vitest.config.ts`
- Create: `test/setup.ts`
- Modify: `package.json` (add test scripts + deps)

- [ ] **Step 1: Initialize git (if not already)**

Run: `git status`

If output is `fatal: not a git repository`, run:
```bash
git init
git branch -m main
```

If it is a git repo, skip this step.

- [ ] **Step 2: Update `.gitignore` for research v2**

Open `.gitignore` and ensure these entries are present (add missing ones):

```gitignore
# Node / Next.js defaults (keep existing)
node_modules
.next
.env.local
.DS_Store

# Research v2 — server-side run storage
/.runs/
```

- [ ] **Step 3: Install Vitest and testing deps**

```bash
npm install -D vitest @vitest/ui @vitejs/plugin-react happy-dom
```

Expected: installs succeed, `package.json` shows new devDependencies.

- [ ] **Step 4: Create Vitest config**

Create `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "happy-dom",
    globals: true,
    setupFiles: ["./test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      reporter: ["text", "html"],
      include: ["src/lib/research/**/*.ts"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

- [ ] **Step 5: Create `test/setup.ts`**

```ts
import { afterEach, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
});
```

- [ ] **Step 6: Add test scripts to `package.json`**

In `package.json`, add under `scripts`:

```json
    "test": "vitest run",
    "test:watch": "vitest",
    "test:ui": "vitest --ui"
```

- [ ] **Step 7: Smoke-test Vitest**

Create `test/sanity.test.ts`:
```ts
import { describe, it, expect } from "vitest";

describe("sanity", () => {
  it("runs", () => {
    expect(1 + 1).toBe(2);
  });
});
```

Run: `npm test`
Expected: 1 test passes, exit code 0.

Then delete `test/sanity.test.ts` (it was just to verify setup).

- [ ] **Step 8: Commit**

```bash
git add .gitignore vitest.config.ts test/setup.ts package.json package-lock.json
git commit -m "chore: set up Vitest + gitignore for research v2"
```

---

## Task 1: Add research v2 types to `src/types/index.ts`

**Files:**
- Modify: `src/types/index.ts`
- Create: `src/types/research.test.ts`

- [ ] **Step 1: Write a type-check test**

Create `src/types/research.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import type {
  SourceId,
  AgentCategory,
  AgentRunStatus,
  AgentDefinition,
  PlannedAgent,
  AgentRunResult,
  ResearchRun,
  SourceItem,
} from "./index";

describe("research v2 types", () => {
  it("SourceId enum includes apify-reddit", () => {
    const id: SourceId = "apify-reddit";
    expect(id).toBe("apify-reddit");
  });

  it("ResearchRun can be constructed", () => {
    const run: ResearchRun = {
      id: "run_1",
      projectId: "proj_1",
      topic: "Ledger",
      mode: "quick",
      status: "draft",
      agents: [],
      estimatedCostUsd: 0,
      createdAt: new Date().toISOString(),
    };
    expect(run.status).toBe("draft");
  });

  it("PlannedAgent fields are typed", () => {
    const agent: PlannedAgent = {
      id: "a_1",
      agentDefId: "reddit-complaints",
      name: "Reddit Complaints Hunter",
      emoji: "😤",
      sourceId: "apify-reddit",
      query: "Ledger problems",
      focus: "purchase pain points",
      status: "pending",
      addedAt: new Date().toISOString(),
    };
    expect(agent.sourceId).toBe("apify-reddit");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- research.test.ts`
Expected: FAIL with "Cannot find name 'SourceId'" or similar type errors.

- [ ] **Step 3: Add types to `src/types/index.ts`**

Append to the **end** of `src/types/index.ts` (after the existing types):

```ts
// ============================================================
// Research v2 types (spec: docs/superpowers/specs/2026-04-24-research-v2-catalog-design.md)
// ============================================================

export type SourceId =
  | "apify-reddit"
  | "apify-twitter"
  | "apify-youtube"
  | "apify-producthunt"
  | "hn-algolia"
  | "tavily";

export type AgentCategory =
  | "complaints"
  | "reviews"
  | "discussions"
  | "comparisons";

export type AgentRunStatus =
  | "pending"
  | "running"
  | "done"
  | "error"
  | "skipped";

export interface AgentDefinition {
  id: string;
  name: string;
  emoji: string;
  sourceId: SourceId;
  description: string;
  category: AgentCategory;
  queryTemplate: string;
  sourceParams: Record<string, unknown>;
  intensityWeight: number;
  minResultsToBeUseful: number;
}

export interface SourceItem {
  title: string;
  url: string;
  content: string;
  author?: string;
  score?: number;
  timestamp?: string;
  domain: string;
  sourceId: SourceId;
  meta?: Record<string, unknown>;
}

export interface AgentRunResult {
  itemsCount: number;
  durationMs: number;
  costEstimateUsd: number;
  items: SourceItem[];
  analysis?: {
    keyProblems: string[];
    userQuotes: Array<{
      text: string;
      url: string;
      author?: string;
      score?: number;
    }>;
    patterns: string[];
    intensity: number;
    summary: string;
  };
  warnings?: string[];
  error?: string;
  fallbackUsed?: SourceId;
}

export interface PlannedAgent {
  id: string;
  agentDefId: string;
  name: string;
  emoji: string;
  sourceId: SourceId;
  query: string;
  focus: string;
  sourceParamsOverride?: Record<string, unknown>;
  status: AgentRunStatus;
  result?: AgentRunResult;
  addedAt: string;
}

export interface ResearchRun {
  id: string;
  projectId: string;
  topic: string;
  context?: string;
  mode: "quick" | "deep";
  status: "draft" | "running" | "done" | "failed" | "partial" | "cancelled";
  agents: PlannedAgent[];
  report?: ResearchReport;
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

- [ ] **Step 4: Extend existing `ResearchProblem` for provenance (optional fields)**

In `src/types/index.ts`, find the existing `ResearchProblem` interface (around line 103) and add two optional fields at the end:

```ts
export interface ResearchProblem {
  problem: string;
  intensity: number;
  mentions: number;
  evidence: string;
  quote?: string;
  solutions?: string[];
  // NEW (v2):
  citedAgentIds?: string[];
  citedUrls?: string[];
}
```

- [ ] **Step 5: Extend `Project` interface with `researchRuns`**

In `src/types/index.ts`, find the existing `Project` interface (around line 135) and add `researchRuns`:

```ts
export interface Project {
  id: string;
  name: string;
  description?: string;
  currentPhase: Phase;
  phases: Record<Phase, PhaseStatus>;
  document: Document;
  messages: Message[];
  researchReport?: ResearchReport; // DEPRECATED v2 — derived from researchRuns[latest].report
  researchRuns?: ResearchRun[]; // NEW v2
  solutionState?: SolutionState;
  productSpec?: ProductSpec;
  createdAt: Date;
  updatedAt: Date;
}
```

- [ ] **Step 6: Run tests**

Run: `npm test -- research.test.ts`
Expected: 3 tests PASS, exit code 0.

- [ ] **Step 7: TypeScript check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add src/types/
git commit -m "feat(research-v2): add types for runs, agents, sources"
```

---

## Task 2: Create agent catalog (2 agents for M1: Reddit + generic-web)

**Files:**
- Create: `src/lib/research/catalog.ts`
- Create: `src/lib/research/catalog.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/research/catalog.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { AGENT_CATALOG, getAgentById, findAgentsBySource } from "./catalog";

describe("agent catalog", () => {
  it("exports at least 2 agents for M1 (Reddit + generic-web)", () => {
    const ids = AGENT_CATALOG.map((a) => a.id);
    expect(ids).toContain("reddit-complaints");
    expect(ids).toContain("generic-web");
  });

  it("all agents have unique ids", () => {
    const ids = AGENT_CATALOG.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("all agents have valid source references", () => {
    const validSources = new Set([
      "apify-reddit",
      "apify-twitter",
      "apify-youtube",
      "apify-producthunt",
      "hn-algolia",
      "tavily",
    ]);
    for (const agent of AGENT_CATALOG) {
      expect(validSources.has(agent.sourceId)).toBe(true);
    }
  });

  it("getAgentById returns the agent or undefined", () => {
    expect(getAgentById("reddit-complaints")?.sourceId).toBe("apify-reddit");
    expect(getAgentById("nonexistent")).toBeUndefined();
  });

  it("findAgentsBySource returns matching agents", () => {
    const redditAgents = findAgentsBySource("apify-reddit");
    expect(redditAgents.length).toBeGreaterThan(0);
    expect(redditAgents.every((a) => a.sourceId === "apify-reddit")).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- catalog.test.ts`
Expected: FAIL with "Cannot find module './catalog'" or similar.

- [ ] **Step 3: Implement the catalog**

Create `src/lib/research/catalog.ts`:
```ts
import type { AgentDefinition, SourceId } from "@/types";

export const AGENT_CATALOG: AgentDefinition[] = [
  {
    id: "reddit-complaints",
    name: "Reddit Complaints Hunter",
    emoji: "😤",
    sourceId: "apify-reddit",
    category: "complaints",
    description:
      "Scrapes Reddit threads where users complain or report problems about the topic.",
    queryTemplate: '"{topic}" (problems OR issues OR frustrated OR broken OR scam)',
    sourceParams: {
      sort: "top",
      time: "year",
      maxItems: 20,
      includeComments: true,
    },
    intensityWeight: 1.0,
    minResultsToBeUseful: 5,
  },
  {
    id: "generic-web",
    name: "Generic Web Search",
    emoji: "🌐",
    sourceId: "tavily",
    category: "discussions",
    description:
      "Broad web search via Tavily for pages not covered by specialized scrapers.",
    queryTemplate: "{topic} problems OR complaints -site:reddit.com -site:x.com",
    sourceParams: {
      maxItems: 10,
      searchDepth: "advanced",
    },
    intensityWeight: 0.6,
    minResultsToBeUseful: 3,
  },
];

export function getAgentById(id: string): AgentDefinition | undefined {
  return AGENT_CATALOG.find((a) => a.id === id);
}

export function findAgentsBySource(sourceId: SourceId): AgentDefinition[] {
  return AGENT_CATALOG.filter((a) => a.sourceId === sourceId);
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- catalog.test.ts`
Expected: 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/research/catalog.ts src/lib/research/catalog.test.ts
git commit -m "feat(research-v2): add agent catalog (Reddit + generic-web)"
```

---

## Task 3: Define `SourceModule` interface + registry

**Files:**
- Create: `src/lib/research/sources/types.ts`
- Create: `src/lib/research/sources/index.ts`

- [ ] **Step 1: Create `src/lib/research/sources/types.ts`**

```ts
import type { SourceId, SourceItem } from "@/types";

export interface FetchParams {
  query: string;
  maxItems: number;
  extraParams?: Record<string, unknown>;
  signal?: AbortSignal;
}

export interface SourceFetchResult {
  items: SourceItem[];
  costUsd: number;
  durationMs: number;
  warnings: string[];
}

export interface SourceModule {
  id: SourceId;
  displayName: string;
  fetch(params: FetchParams): Promise<SourceFetchResult>;
  estimateCost(params: FetchParams): number;
}
```

- [ ] **Step 2: Create empty registry**

Create `src/lib/research/sources/index.ts`:
```ts
import type { SourceId } from "@/types";
import type { SourceModule } from "./types";

const registry: Partial<Record<SourceId, SourceModule>> = {};

export function registerSource(source: SourceModule): void {
  registry[source.id] = source;
}

export function getSource(id: SourceId): SourceModule {
  const src = registry[id];
  if (!src) {
    throw new Error(`Source not registered: ${id}`);
  }
  return src;
}

export function listSources(): SourceModule[] {
  return Object.values(registry).filter(
    (s): s is SourceModule => s !== undefined,
  );
}

export function resetRegistry(): void {
  for (const key of Object.keys(registry) as SourceId[]) {
    delete registry[key];
  }
}
```

- [ ] **Step 3: Quick compile check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/research/sources/
git commit -m "feat(research-v2): add SourceModule interface + registry"
```

---

## Task 4: Implement `ApifyClient` with polling + timeout + abort

**Files:**
- Create: `src/lib/research/sources/apify-client.ts`
- Create: `src/lib/research/sources/apify-client.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/research/sources/apify-client.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { ApifyClient } from "./apify-client";

describe("ApifyClient", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("runs an actor, polls until SUCCEEDED, returns dataset items", async () => {
    const runId = "run_xyz";
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: runId, status: "RUNNING", stats: { computeUnits: 0 } } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: runId,
              status: "SUCCEEDED",
              stats: { computeUnits: 0.05 },
              defaultDatasetId: "ds_1",
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ title: "hi" }]), { status: 200 }),
      );

    const client = new ApifyClient("fake-key");
    const result = await client.runActor(
      "someone/actor",
      { foo: "bar" },
      { pollIntervalMs: 1, timeoutMs: 5000 },
    );

    expect(result.items).toEqual([{ title: "hi" }]);
    expect(result.computeUnits).toBe(0.05);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("throws when actor FAILED", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r1", status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r1", status: "FAILED" } }), { status: 200 }),
      );

    const client = new ApifyClient("fake-key");
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 1, timeoutMs: 5000 }),
    ).rejects.toThrow(/FAILED/);
  });

  it("times out when polling exceeds timeoutMs", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r1", status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { id: "r1", status: "RUNNING" } }), { status: 200 }),
      );

    const client = new ApifyClient("fake-key");
    await expect(
      client.runActor("someone/actor", {}, { pollIntervalMs: 5, timeoutMs: 20 }),
    ).rejects.toThrow(/timed out/i);
  });

  it("aborts when signal is triggered", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: "r1", status: "READY" } }), { status: 201 }),
      )
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { id: "r1", status: "RUNNING" } }), { status: 200 }),
      );

    const controller = new AbortController();
    const client = new ApifyClient("fake-key");
    const p = client.runActor(
      "someone/actor",
      {},
      { pollIntervalMs: 5, timeoutMs: 5000, signal: controller.signal },
    );
    setTimeout(() => controller.abort(), 10);
    await expect(p).rejects.toThrow(/aborted/i);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- apify-client.test.ts`
Expected: FAIL with "Cannot find module './apify-client'".

- [ ] **Step 3: Implement `ApifyClient`**

Create `src/lib/research/sources/apify-client.ts`:
```ts
export interface ApifyRunOpts {
  pollIntervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface ApifyRunResult<T = unknown> {
  runId: string;
  items: T[];
  computeUnits: number;
  status: "SUCCEEDED" | "FAILED" | "ABORTED" | "TIMED-OUT";
}

const APIFY_BASE = "https://api.apify.com/v2";

export class ApifyClient {
  constructor(private apiKey: string) {
    if (!apiKey) {
      throw new Error("ApifyClient: apiKey is required");
    }
  }

  async runActor<T = unknown>(
    actorId: string,
    input: unknown,
    opts: ApifyRunOpts = {},
  ): Promise<ApifyRunResult<T>> {
    const pollIntervalMs = opts.pollIntervalMs ?? 2000;
    const timeoutMs = opts.timeoutMs ?? 3 * 60 * 1000;
    const deadline = Date.now() + timeoutMs;

    const startRes = await fetch(
      `${APIFY_BASE}/acts/${encodeURIComponent(actorId)}/runs?token=${this.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: opts.signal,
      },
    );
    if (!startRes.ok) {
      throw new Error(
        `Apify actor start failed (${startRes.status}): ${await startRes.text()}`,
      );
    }
    const startJson = (await startRes.json()) as {
      data: { id: string; status: string };
    };
    const runId = startJson.data.id;

    let last: {
      status: string;
      computeUnits: number;
      defaultDatasetId?: string;
    } = { status: startJson.data.status, computeUnits: 0 };

    while (true) {
      if (opts.signal?.aborted) {
        throw new Error("Apify run aborted by signal");
      }
      if (Date.now() > deadline) {
        throw new Error(`Apify run ${runId} timed out after ${timeoutMs}ms`);
      }

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, pollIntervalMs);
        opts.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new Error("Apify run aborted by signal"));
        }, { once: true });
      });

      const statusRes = await fetch(
        `${APIFY_BASE}/actor-runs/${runId}?token=${this.apiKey}`,
        { signal: opts.signal },
      );
      if (!statusRes.ok) {
        throw new Error(
          `Apify status fetch failed (${statusRes.status}): ${await statusRes.text()}`,
        );
      }
      const statusJson = (await statusRes.json()) as {
        data: {
          status: string;
          stats?: { computeUnits?: number };
          defaultDatasetId?: string;
        };
      };
      last = {
        status: statusJson.data.status,
        computeUnits: statusJson.data.stats?.computeUnits ?? 0,
        defaultDatasetId: statusJson.data.defaultDatasetId,
      };

      if (last.status === "SUCCEEDED") break;
      if (last.status === "FAILED" || last.status === "ABORTED" || last.status === "TIMED-OUT") {
        throw new Error(`Apify run ${runId} status: ${last.status}`);
      }
    }

    if (!last.defaultDatasetId) {
      return {
        runId,
        items: [],
        computeUnits: last.computeUnits,
        status: last.status as ApifyRunResult["status"],
      };
    }
    const itemsRes = await fetch(
      `${APIFY_BASE}/datasets/${last.defaultDatasetId}/items?token=${this.apiKey}&format=json`,
      { signal: opts.signal },
    );
    if (!itemsRes.ok) {
      throw new Error(
        `Apify items fetch failed (${itemsRes.status}): ${await itemsRes.text()}`,
      );
    }
    const items = (await itemsRes.json()) as T[];

    return {
      runId,
      items,
      computeUnits: last.computeUnits,
      status: "SUCCEEDED",
    };
  }
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- apify-client.test.ts`
Expected: 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/research/sources/apify-client.ts src/lib/research/sources/apify-client.test.ts
git commit -m "feat(research-v2): add ApifyClient with polling/timeout/abort"
```

---

## Task 5: Implement `apify-reddit` source module

**Files:**
- Create: `src/lib/research/sources/apify-reddit.ts`
- Create: `src/lib/research/sources/apify-reddit.test.ts`
- Create: `src/lib/research/sources/__fixtures__/apify-reddit-sample.json`

- [ ] **Step 1: Create the fixture**

Create `src/lib/research/sources/__fixtures__/apify-reddit-sample.json` with a minimal realistic shape matching common Reddit-scraper actor outputs:

```json
[
  {
    "title": "My Ledger stopped working after firmware update",
    "url": "https://reddit.com/r/ledgerwallet/comments/abc123",
    "body": "Updated to latest firmware and now my Ledger Nano X is bricked. Support ticket 3 days, no response.",
    "author": "user1",
    "upVotes": 42,
    "createdAt": "2024-11-10T12:00:00.000Z",
    "numberOfComments": 12,
    "comments": [
      {
        "body": "Same happened to me. This is unacceptable.",
        "author": "user2",
        "upVotes": 8,
        "createdAt": "2024-11-10T13:00:00.000Z"
      }
    ]
  },
  {
    "title": "Anyone else having trouble with Ledger Live syncing?",
    "url": "https://reddit.com/r/ledgerwallet/comments/def456",
    "body": "It keeps getting stuck at 47%. Tried reinstall, router restart, nothing works.",
    "author": "user3",
    "upVotes": 15,
    "createdAt": "2024-12-01T08:00:00.000Z",
    "numberOfComments": 5,
    "comments": []
  }
]
```

- [ ] **Step 2: Write the failing test**

Create `src/lib/research/sources/apify-reddit.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createApifyRedditSource } from "./apify-reddit";

const fixture = JSON.parse(
  readFileSync(
    join(__dirname, "__fixtures__/apify-reddit-sample.json"),
    "utf-8",
  ),
);

describe("apify-reddit source", () => {
  beforeEach(() => {
    process.env.APIFY_API_KEY = "test-key";
  });

  it("id is 'apify-reddit'", () => {
    const src = createApifyRedditSource();
    expect(src.id).toBe("apify-reddit");
  });

  it("fetch returns SourceItems mapped from Apify output", async () => {
    const src = createApifyRedditSource({
      actorId: "test/actor",
      client: {
        runActor: vi.fn().mockResolvedValue({
          runId: "r1",
          items: fixture,
          computeUnits: 0.03,
          status: "SUCCEEDED",
        }),
      },
    });

    const result = await src.fetch({ query: "Ledger problems", maxItems: 20 });

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      title: "My Ledger stopped working after firmware update",
      url: "https://reddit.com/r/ledgerwallet/comments/abc123",
      author: "user1",
      score: 42,
      domain: "reddit.com",
      sourceId: "apify-reddit",
    });
    expect(result.items[0].content).toContain("bricked");
    expect(result.items[0].content).toContain("Same happened to me");
    expect(result.costUsd).toBeGreaterThan(0);
  });

  it("estimateCost scales with maxItems", () => {
    const src = createApifyRedditSource();
    const low = src.estimateCost({ query: "x", maxItems: 5 });
    const high = src.estimateCost({ query: "x", maxItems: 50 });
    expect(high).toBeGreaterThan(low);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- apify-reddit.test.ts`
Expected: FAIL with "Cannot find module './apify-reddit'".

- [ ] **Step 4: Implement `apify-reddit`**

Create `src/lib/research/sources/apify-reddit.ts`:
```ts
import type { SourceItem } from "@/types";
import type { SourceModule, FetchParams, SourceFetchResult } from "./types";
import { ApifyClient } from "./apify-client";

const DEFAULT_ACTOR_ID =
  process.env.APIFY_REDDIT_ACTOR_ID ?? "trudax/reddit-scraper";

const APIFY_COMPUTE_COST_USD = 0.25; // indicative $ per compute unit

interface RedditActorItem {
  title?: string;
  url?: string;
  body?: string;
  author?: string;
  upVotes?: number;
  createdAt?: string;
  numberOfComments?: number;
  comments?: Array<{
    body?: string;
    author?: string;
    upVotes?: number;
    createdAt?: string;
  }>;
}

interface ClientLike {
  runActor(
    actorId: string,
    input: unknown,
    opts?: { pollIntervalMs?: number; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<{ items: unknown[]; computeUnits: number }>;
}

export function createApifyRedditSource(opts?: {
  actorId?: string;
  client?: ClientLike;
}): SourceModule {
  const actorId = opts?.actorId ?? DEFAULT_ACTOR_ID;
  const clientFactory = (): ClientLike => {
    if (opts?.client) return opts.client;
    const key = process.env.APIFY_API_KEY;
    if (!key) throw new Error("APIFY_API_KEY not set in env");
    return new ApifyClient(key);
  };

  return {
    id: "apify-reddit",
    displayName: "Reddit (via Apify)",

    estimateCost(params: FetchParams): number {
      const units = Math.max(0.02, (params.maxItems / 20) * 0.05);
      return units * APIFY_COMPUTE_COST_USD;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const client = clientFactory();
      const started = Date.now();
      const extra = (params.extraParams ?? {}) as Record<string, unknown>;

      const input = {
        searches: [params.query],
        sort: extra.sort ?? "top",
        time: extra.time ?? "year",
        maxItems: params.maxItems,
        maxComments: extra.maxComments ?? 10,
        includeComments: extra.includeComments ?? true,
      };

      const warnings: string[] = [];
      let rawItems: RedditActorItem[] = [];
      let computeUnits = 0;

      try {
        const result = await client.runActor(actorId, input, {
          timeoutMs: 3 * 60 * 1000,
          signal: params.signal,
        });
        rawItems = result.items as RedditActorItem[];
        computeUnits = result.computeUnits;
      } catch (err) {
        throw new Error(
          `apify-reddit fetch failed: ${(err as Error).message}`,
        );
      }

      const items: SourceItem[] = rawItems
        .filter((i) => i.url && i.title)
        .slice(0, params.maxItems)
        .map((i) => {
          const commentsText = (i.comments ?? [])
            .map((c) => `[${c.author ?? "anon"} (${c.upVotes ?? 0})]: ${c.body ?? ""}`)
            .join("\n");
          const content = [i.body ?? "", commentsText].filter(Boolean).join("\n\n---\n\n");
          return {
            title: i.title as string,
            url: i.url as string,
            content,
            author: i.author,
            score: i.upVotes,
            timestamp: i.createdAt,
            domain: "reddit.com",
            sourceId: "apify-reddit",
            meta: {
              commentsCount: i.numberOfComments,
              actorId,
            },
          };
        });

      if (items.length === 0) {
        warnings.push("apify-reddit returned zero usable items");
      }

      return {
        items,
        costUsd: computeUnits * APIFY_COMPUTE_COST_USD,
        durationMs: Date.now() - started,
        warnings,
      };
    },
  };
}
```

- [ ] **Step 5: Run tests**

Run: `npm test -- apify-reddit.test.ts`
Expected: 3 tests PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/research/sources/apify-reddit.ts src/lib/research/sources/apify-reddit.test.ts src/lib/research/sources/__fixtures__/
git commit -m "feat(research-v2): add apify-reddit source module with fixture"
```

---

## Task 6: Refactor Tavily into a `SourceModule`

**Files:**
- Create: `src/lib/research/sources/tavily.ts`
- Create: `src/lib/research/sources/tavily.test.ts`
- Create: `src/lib/research/sources/__fixtures__/tavily-sample.json`

- [ ] **Step 1: Create fixture matching Tavily's API shape**

Create `src/lib/research/sources/__fixtures__/tavily-sample.json`:
```json
{
  "answer": "Users report common pain points with Ledger: slow customer support, firmware bugs, and shipping delays.",
  "results": [
    {
      "title": "Ledger review 2024: still the best hardware wallet?",
      "url": "https://example-blog.com/ledger-review",
      "content": "After 6 months of daily use, I have a lot to say about Ledger. The UX is dated and support is slow to respond.",
      "score": 0.89,
      "published_date": "2024-10-15"
    },
    {
      "title": "Why I stopped using Ledger",
      "url": "https://mediumblog.example/why-stop-ledger",
      "content": "The leak scandal and poor recovery experience pushed me to Trezor. Here is my journey.",
      "score": 0.82,
      "published_date": "2024-08-20"
    }
  ]
}
```

- [ ] **Step 2: Write the failing test**

Create `src/lib/research/sources/tavily.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTavilySource } from "./tavily";

const fixture = JSON.parse(
  readFileSync(join(__dirname, "__fixtures__/tavily-sample.json"), "utf-8"),
);

describe("tavily source", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.TAVILY_API_KEY = "test-tavily-key";
    fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(fixture), { status: 200 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  it("id is 'tavily'", () => {
    const src = createTavilySource();
    expect(src.id).toBe("tavily");
  });

  it("fetch returns mapped SourceItems", async () => {
    const src = createTavilySource();
    const result = await src.fetch({
      query: "Ledger problems",
      maxItems: 10,
    });

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      title: "Ledger review 2024: still the best hardware wallet?",
      url: "https://example-blog.com/ledger-review",
      sourceId: "tavily",
    });
    expect(result.items[0].domain).toBe("example-blog.com");
    expect(result.costUsd).toBeCloseTo(0.005, 3);
  });

  it("estimateCost returns a fixed small number", () => {
    const src = createTavilySource();
    const cost = src.estimateCost({ query: "x", maxItems: 10 });
    expect(cost).toBeGreaterThan(0);
    expect(cost).toBeLessThan(0.02);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- tavily.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 4: Implement `tavily.ts`**

Create `src/lib/research/sources/tavily.ts`:
```ts
import type { SourceItem } from "@/types";
import type { SourceModule, FetchParams, SourceFetchResult } from "./types";

const TAVILY_COST_PER_CALL_USD = 0.005;

interface TavilyResponse {
  answer?: string;
  results?: Array<{
    title: string;
    url: string;
    content: string;
    score?: number;
    published_date?: string;
  }>;
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "unknown";
  }
}

export function createTavilySource(): SourceModule {
  return {
    id: "tavily",
    displayName: "Tavily (generic web)",

    estimateCost(): number {
      return TAVILY_COST_PER_CALL_USD;
    },

    async fetch(params: FetchParams): Promise<SourceFetchResult> {
      const key = process.env.TAVILY_API_KEY;
      if (!key) throw new Error("TAVILY_API_KEY not set in env");

      const started = Date.now();
      const extra = (params.extraParams ?? {}) as Record<string, unknown>;

      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: key,
          query: params.query,
          search_depth: extra.searchDepth ?? "advanced",
          max_results: params.maxItems,
          include_answer: true,
        }),
        signal: params.signal,
      });
      if (!res.ok) {
        throw new Error(`Tavily call failed (${res.status}): ${await res.text()}`);
      }
      const data = (await res.json()) as TavilyResponse;

      const items: SourceItem[] = (data.results ?? []).map((r) => ({
        title: r.title,
        url: r.url,
        content: r.content,
        score: r.score,
        timestamp: r.published_date,
        domain: extractDomain(r.url),
        sourceId: "tavily",
        meta: { tavilyAnswer: data.answer },
      }));

      return {
        items,
        costUsd: TAVILY_COST_PER_CALL_USD,
        durationMs: Date.now() - started,
        warnings: items.length === 0 ? ["Tavily returned 0 results"] : [],
      };
    },
  };
}
```

- [ ] **Step 5: Run tests**

Run: `npm test -- tavily.test.ts`
Expected: 3 tests PASS.

- [ ] **Step 6: Wire both sources into the registry at app startup**

Create `src/lib/research/sources/bootstrap.ts`:
```ts
import { registerSource, resetRegistry } from "./index";
import { createApifyRedditSource } from "./apify-reddit";
import { createTavilySource } from "./tavily";

let bootstrapped = false;

export function bootstrapSources(): void {
  if (bootstrapped) return;
  registerSource(createApifyRedditSource());
  registerSource(createTavilySource());
  bootstrapped = true;
}

export function rebootstrapForTests(): void {
  resetRegistry();
  bootstrapped = false;
  bootstrapSources();
}
```

- [ ] **Step 7: Commit**

```bash
git add src/lib/research/sources/tavily.ts src/lib/research/sources/tavily.test.ts src/lib/research/sources/bootstrap.ts src/lib/research/sources/__fixtures__/tavily-sample.json
git commit -m "feat(research-v2): add Tavily SourceModule + bootstrap registry"
```

---

## Task 7: Implement the filesystem `run-store`

**Files:**
- Create: `src/lib/research/run-store.ts`
- Create: `src/lib/research/run-store.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/research/run-store.test.ts`:
```ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  configureRunStore,
  writeRun,
  readRun,
  listRuns,
  deleteRun,
  cleanupStaleRuns,
} from "./run-store";
import type { ResearchRun } from "@/types";

function makeRun(overrides: Partial<ResearchRun> = {}): ResearchRun {
  return {
    id: "run_" + Math.random().toString(36).slice(2, 8),
    projectId: "proj_1",
    topic: "Ledger",
    mode: "quick",
    status: "draft",
    agents: [],
    estimatedCostUsd: 0.1,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("run-store", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "runs-"));
    configureRunStore({ dir: tmpDir });
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("writes and reads a run", async () => {
    const run = makeRun();
    await writeRun(run);
    const loaded = await readRun(run.id);
    expect(loaded?.id).toBe(run.id);
    expect(loaded?.topic).toBe("Ledger");
  });

  it("returns null when reading a missing run", async () => {
    const res = await readRun("nonexistent");
    expect(res).toBeNull();
  });

  it("lists runs, optionally filtered by projectId", async () => {
    await writeRun(makeRun({ projectId: "p1" }));
    await writeRun(makeRun({ projectId: "p1" }));
    await writeRun(makeRun({ projectId: "p2" }));

    expect(await listRuns()).toHaveLength(3);
    expect(await listRuns("p1")).toHaveLength(2);
    expect(await listRuns("p2")).toHaveLength(1);
  });

  it("deletes a run", async () => {
    const run = makeRun();
    await writeRun(run);
    await deleteRun(run.id);
    expect(await readRun(run.id)).toBeNull();
  });

  it("cleanupStaleRuns removes runs older than maxAgeMs", async () => {
    const old = makeRun({
      createdAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    });
    const fresh = makeRun();
    await writeRun(old);
    await writeRun(fresh);

    const removed = await cleanupStaleRuns(24 * 3600 * 1000);
    expect(removed).toBe(1);
    expect(await readRun(fresh.id)).not.toBeNull();
    expect(await readRun(old.id)).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- run-store.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `run-store.ts`**

Create `src/lib/research/run-store.ts`:
```ts
import { mkdir, readFile, writeFile, unlink, readdir, rename } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { ResearchRun } from "@/types";

let dir = resolve(process.cwd(), ".runs");

export function configureRunStore(opts: { dir: string }): void {
  dir = resolve(opts.dir);
}

async function ensureDir(): Promise<void> {
  await mkdir(dir, { recursive: true });
}

function pathFor(runId: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(runId)) {
    throw new Error(`Invalid runId: ${runId}`);
  }
  return join(dir, `${runId}.json`);
}

export async function writeRun(run: ResearchRun): Promise<void> {
  await ensureDir();
  const dest = pathFor(run.id);
  const tmp = `${dest}.tmp`;
  await writeFile(tmp, JSON.stringify(run, null, 2), "utf-8");
  await rename(tmp, dest);
}

export async function readRun(runId: string): Promise<ResearchRun | null> {
  try {
    const content = await readFile(pathFor(runId), "utf-8");
    return JSON.parse(content) as ResearchRun;
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function listRuns(projectId?: string): Promise<ResearchRun[]> {
  await ensureDir();
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json") && !f.endsWith(".tmp.json"));
  const runs: ResearchRun[] = [];
  for (const file of files) {
    try {
      const content = await readFile(join(dir, file), "utf-8");
      const run = JSON.parse(content) as ResearchRun;
      if (!projectId || run.projectId === projectId) {
        runs.push(run);
      }
    } catch {
      // skip malformed
    }
  }
  return runs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteRun(runId: string): Promise<void> {
  try {
    await unlink(pathFor(runId));
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
}

export async function cleanupStaleRuns(maxAgeMs: number): Promise<number> {
  const runs = await listRuns();
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  for (const run of runs) {
    if (new Date(run.createdAt).getTime() < cutoff) {
      await deleteRun(run.id);
      removed++;
    }
  }
  return removed;
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- run-store.test.ts`
Expected: 5 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/research/run-store.ts src/lib/research/run-store.test.ts
git commit -m "feat(research-v2): filesystem run-store with atomic writes"
```

---

## Task 8: Implement the `planner` (Gemini → ResearchRun draft)

**Files:**
- Create: `src/lib/research/planner.ts`
- Create: `src/lib/research/planner.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/research/planner.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { generatePlan } from "./planner";

describe("planner", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini";
    process.env.GEMINI_MODEL = "gemini-2.0-flash";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  function mockGeminiResponse(text: string) {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text }] } }],
        }),
        { status: 200 },
      ),
    );
  }

  it("produces a valid ResearchRun draft with agents from catalog", async () => {
    mockGeminiResponse(
      JSON.stringify({
        selected: [
          {
            agentDefId: "reddit-complaints",
            query: "Ledger problems firmware",
            focus: "firmware bug complaints",
          },
          {
            agentDefId: "generic-web",
            query: "Ledger review 2024 issues",
            focus: "third-party reviews",
          },
        ],
      }),
    );

    const run = await generatePlan({
      projectId: "p1",
      topic: "Ledger hardware wallet problems",
      mode: "quick",
    });

    expect(run.status).toBe("draft");
    expect(run.agents).toHaveLength(2);
    expect(run.agents[0].agentDefId).toBe("reddit-complaints");
    expect(run.agents[0].sourceId).toBe("apify-reddit");
    expect(run.estimatedCostUsd).toBeGreaterThan(0);
  });

  it("maps unknown agentDefId to generic-web with a warning", async () => {
    mockGeminiResponse(
      JSON.stringify({
        selected: [
          {
            agentDefId: "nonexistent-agent",
            query: "x",
            focus: "y",
          },
        ],
      }),
    );

    const run = await generatePlan({
      projectId: "p1",
      topic: "whatever",
      mode: "quick",
    });

    expect(run.agents).toHaveLength(1);
    expect(run.agents[0].agentDefId).toBe("generic-web");
  });

  it("falls back to 2 default agents when Gemini returns invalid JSON", async () => {
    mockGeminiResponse("not json at all");

    const run = await generatePlan({
      projectId: "p1",
      topic: "whatever",
      mode: "quick",
    });

    expect(run.agents.length).toBeGreaterThan(0);
    expect(run.agents.map((a) => a.agentDefId)).toContain("generic-web");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- planner.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `planner.ts`**

Create `src/lib/research/planner.ts`:
```ts
import { AGENT_CATALOG, getAgentById } from "./catalog";
import type {
  AgentDefinition,
  PlannedAgent,
  ResearchRun,
} from "@/types";

interface GeneratePlanParams {
  projectId: string;
  topic: string;
  context?: string;
  mode: "quick" | "deep";
}

interface GeminiSelection {
  agentDefId: string;
  query: string;
  focus: string;
  sourceParamsOverride?: Record<string, unknown>;
}

const COST_PER_AGENT_ROUGH_USD = 0.1;

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

async function callGemini(prompt: string, maxTokens = 1500): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");
  const model = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) throw new Error(`Gemini call failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

function parseGeminiJSON<T>(raw: string): T | null {
  let clean = raw.trim();
  if (clean.startsWith("```")) {
    clean = clean.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  }
  try {
    return JSON.parse(clean) as T;
  } catch {
    return null;
  }
}

function buildPrompt(params: GeneratePlanParams): string {
  const targetCount = params.mode === "quick" ? 3 : 6;
  const catalogSummary = AGENT_CATALOG.map(
    (a) =>
      `- id: "${a.id}" | source: ${a.sourceId} | category: ${a.category} | ${a.description}`,
  ).join("\n");

  return `You are a research strategist. Pick agents from the provided catalog to investigate the topic.

TOPIC: "${params.topic}"
CONTEXT: "${params.context ?? "none"}"
MODE: ${params.mode} (select ~${targetCount} agents)

AVAILABLE AGENTS:
${catalogSummary}

For each selected agent, formulate:
- "query": a specific search query adapted to the topic (use the agent's template as inspiration)
- "focus": a single-line description of what this agent should look for

Return STRICT JSON only, no prose, no markdown fences:
{
  "selected": [
    { "agentDefId": "<catalog id>", "query": "...", "focus": "..." }
  ]
}`;
}

function fallbackPlan(): GeminiSelection[] {
  return [
    {
      agentDefId: "reddit-complaints",
      query: "{topic} problems complaints",
      focus: "Reddit complaints (fallback plan)",
    },
    {
      agentDefId: "generic-web",
      query: "{topic} problems site:-reddit.com",
      focus: "Generic web complaints (fallback plan)",
    },
  ];
}

function mapSelectionToPlannedAgent(
  sel: GeminiSelection,
  topic: string,
): PlannedAgent {
  const def = getAgentById(sel.agentDefId) ?? getAgentById("generic-web");
  const chosen = def as AgentDefinition;
  const query = (sel.query ?? chosen.queryTemplate).replace("{topic}", topic);
  return {
    id: makeId("ag"),
    agentDefId: chosen.id,
    name: chosen.name,
    emoji: chosen.emoji,
    sourceId: chosen.sourceId,
    query,
    focus: sel.focus ?? chosen.description,
    sourceParamsOverride: sel.sourceParamsOverride,
    status: "pending",
    addedAt: new Date().toISOString(),
  };
}

export async function generatePlan(
  params: GeneratePlanParams,
): Promise<ResearchRun> {
  const prompt = buildPrompt(params);
  let selections: GeminiSelection[] = [];

  try {
    const raw = await callGemini(prompt);
    const parsed = parseGeminiJSON<{ selected?: GeminiSelection[] }>(raw);
    selections = parsed?.selected ?? [];
  } catch {
    selections = [];
  }

  if (selections.length === 0) {
    selections = fallbackPlan();
  }

  const agents = selections.map((s) => mapSelectionToPlannedAgent(s, params.topic));
  const estimatedCostUsd = agents.length * COST_PER_AGENT_ROUGH_USD;

  return {
    id: makeId("run"),
    projectId: params.projectId,
    topic: params.topic,
    context: params.context,
    mode: params.mode,
    status: "draft",
    agents,
    estimatedCostUsd,
    createdAt: new Date().toISOString(),
  };
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- planner.test.ts`
Expected: 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/research/planner.ts src/lib/research/planner.test.ts
git commit -m "feat(research-v2): add planner (Gemini → ResearchRun draft)"
```

---

## Task 9: Implement the orchestrator

**Files:**
- Create: `src/lib/research/orchestrator.ts`
- Create: `src/lib/research/orchestrator.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/research/orchestrator.test.ts`:
```ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ResearchRun, SourceItem } from "@/types";
import { configureRunStore, readRun } from "./run-store";
import { runPlan } from "./orchestrator";
import { resetRegistry, registerSource } from "./sources";

function makeRun(): ResearchRun {
  return {
    id: "run_test",
    projectId: "p1",
    topic: "Ledger",
    mode: "quick",
    status: "draft",
    agents: [
      {
        id: "ag_1",
        agentDefId: "reddit-complaints",
        name: "Reddit",
        emoji: "😤",
        sourceId: "apify-reddit",
        query: "Ledger problems",
        focus: "complaints",
        status: "pending",
        addedAt: new Date().toISOString(),
      },
    ],
    estimatedCostUsd: 0.1,
    createdAt: new Date().toISOString(),
  };
}

describe("orchestrator.runPlan", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "orch-"));
    configureRunStore({ dir: tmp });
    resetRegistry();
  });

  it("runs each agent, stores result, marks run done", async () => {
    const items: SourceItem[] = [
      {
        title: "t",
        url: "u",
        content: "c",
        domain: "reddit.com",
        sourceId: "apify-reddit",
      },
    ];
    registerSource({
      id: "apify-reddit",
      displayName: "mock-reddit",
      estimateCost: () => 0.05,
      fetch: async () => ({
        items,
        costUsd: 0.03,
        durationMs: 10,
        warnings: [],
      }),
    });

    const analyzeMock = vi.fn().mockResolvedValue({
      keyProblems: ["Firmware bugs"],
      userQuotes: [],
      patterns: [],
      intensity: 6,
      summary: "bugs reported",
    });
    const synthesizeMock = vi.fn().mockResolvedValue({
      report: "# Report",
      title: "Ledger",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 1, totalTimeMs: 10, agentCount: 1 },
      completedAt: new Date(),
    });

    await runPlan(makeRun(), {
      analyzeAgent: analyzeMock,
      synthesize: synthesizeMock,
    });

    const persisted = await readRun("run_test");
    expect(persisted?.status).toBe("done");
    expect(persisted?.agents[0].status).toBe("done");
    expect(persisted?.agents[0].result?.analysis?.intensity).toBe(6);
    expect(persisted?.report?.title).toBe("Ledger");
    rmSync(tmp, { recursive: true, force: true });
  });

  it("marks agent error and run partial on source failure, still synthesizes", async () => {
    registerSource({
      id: "apify-reddit",
      displayName: "mock",
      estimateCost: () => 0,
      fetch: async () => {
        throw new Error("boom");
      },
    });
    registerSource({
      id: "tavily",
      displayName: "mock-tavily",
      estimateCost: () => 0.005,
      fetch: async () => ({ items: [], costUsd: 0, durationMs: 1, warnings: [] }),
    });

    const run: ResearchRun = {
      ...makeRun(),
      id: "run_fail",
      agents: [
        makeRun().agents[0],
        {
          ...makeRun().agents[0],
          id: "ag_2",
          sourceId: "tavily",
          agentDefId: "generic-web",
        },
      ],
    };

    const synth = vi.fn().mockResolvedValue({
      report: "partial",
      title: "Ledger",
      agents: [],
      insights: [],
      topProblems: [],
      stats: { totalSources: 0, totalTimeMs: 0, agentCount: 0 },
      completedAt: new Date(),
    });

    await runPlan(run, {
      analyzeAgent: vi.fn().mockResolvedValue(undefined),
      synthesize: synth,
    });

    const persisted = await readRun("run_fail");
    expect(persisted?.agents[0].status).toBe("error");
    expect(persisted?.agents[1].status).toBe("done");
    expect(persisted?.status).toBe("partial");
    rmSync(tmp, { recursive: true, force: true });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- orchestrator.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `orchestrator.ts`**

Create `src/lib/research/orchestrator.ts`:
```ts
import type {
  AgentRunResult,
  PlannedAgent,
  ResearchReport,
  ResearchRun,
} from "@/types";
import { writeRun } from "./run-store";
import { getSource } from "./sources";

export interface OrchestratorHooks {
  analyzeAgent: (
    agent: PlannedAgent,
    items: AgentRunResult["items"],
  ) => Promise<AgentRunResult["analysis"] | undefined>;
  synthesize: (run: ResearchRun) => Promise<ResearchReport>;
}

function now(): string {
  return new Date().toISOString();
}

async function runOneAgent(
  run: ResearchRun,
  agent: PlannedAgent,
  hooks: OrchestratorHooks,
): Promise<void> {
  agent.status = "running";
  await writeRun(run);

  const started = Date.now();
  try {
    const source = getSource(agent.sourceId);
    const fetchResult = await source.fetch({
      query: agent.query,
      maxItems:
        (agent.sourceParamsOverride?.maxItems as number) ??
        (run.mode === "quick" ? 10 : 20),
      extraParams: agent.sourceParamsOverride,
    });

    const analysis = await hooks.analyzeAgent(agent, fetchResult.items);

    agent.result = {
      itemsCount: fetchResult.items.length,
      durationMs: Date.now() - started,
      costEstimateUsd: fetchResult.costUsd,
      items: fetchResult.items,
      analysis,
      warnings: fetchResult.warnings,
    };
    agent.status = "done";
  } catch (err) {
    agent.status = "error";
    agent.result = {
      itemsCount: 0,
      durationMs: Date.now() - started,
      costEstimateUsd: 0,
      items: [],
      error: (err as Error).message,
    };
  }
  await writeRun(run);
}

export async function runPlan(
  run: ResearchRun,
  hooks: OrchestratorHooks,
): Promise<void> {
  run.status = "running";
  run.startedAt = now();
  await writeRun(run);

  await Promise.all(run.agents.map((a) => runOneAgent(run, a, hooks)));

  const successCount = run.agents.filter((a) => a.status === "done").length;
  run.actualCostUsd = run.agents.reduce(
    (sum, a) => sum + (a.result?.costEstimateUsd ?? 0),
    0,
  );

  if (successCount === 0) {
    run.status = "failed";
  } else {
    try {
      run.report = await hooks.synthesize(run);
    } catch (err) {
      run.error = `synthesis failed: ${(err as Error).message}`;
    }
    run.status = successCount < run.agents.length ? "partial" : "done";
  }

  run.completedAt = now();
  await writeRun(run);
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- orchestrator.test.ts`
Expected: 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/research/orchestrator.ts src/lib/research/orchestrator.test.ts
git commit -m "feat(research-v2): add orchestrator with per-agent isolation"
```

---

## Task 10: Implement the synthesizer (Gemini → ResearchReport)

**Files:**
- Create: `src/lib/research/synthesizer.ts`
- Create: `src/lib/research/synthesizer.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/research/synthesizer.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { synthesize, analyzeAgent } from "./synthesizer";
import type { PlannedAgent, ResearchRun, SourceItem } from "@/types";

describe("synthesizer", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-gemini";
    process.env.GEMINI_MODEL = "gemini-2.0-flash";
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  function mockGeminiJson(obj: unknown) {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }],
        }),
        { status: 200 },
      ),
    );
  }

  it("analyzeAgent returns structured analysis for a few items", async () => {
    mockGeminiJson({
      keyProblems: ["Firmware bugs"],
      userQuotes: [{ text: "bricked", url: "u1" }],
      patterns: ["frequent support delays"],
      intensity: 7,
      summary: "Users report widespread bricking after firmware updates",
    });

    const agent: PlannedAgent = {
      id: "ag1",
      agentDefId: "reddit-complaints",
      name: "Reddit",
      emoji: "😤",
      sourceId: "apify-reddit",
      query: "Ledger problems",
      focus: "complaints",
      status: "running",
      addedAt: new Date().toISOString(),
    };
    const items: SourceItem[] = [
      {
        title: "bricked",
        url: "u1",
        content: "bricked after update",
        domain: "reddit.com",
        sourceId: "apify-reddit",
      },
    ];

    const res = await analyzeAgent(agent, items);
    expect(res?.intensity).toBe(7);
    expect(res?.keyProblems).toContain("Firmware bugs");
  });

  it("synthesize returns ResearchReport with topProblems", async () => {
    mockGeminiJson({
      title: "Ledger Complaints Report",
      insights: ["Users hate firmware updates"],
      topProblems: [
        {
          problem: "Firmware updates brick the device",
          intensity: 8,
          mentions: 12,
          evidence: "Multiple threads across 2024",
          quote: "bricked after 1 week",
          citedAgentIds: ["ag1"],
          citedUrls: ["u1"],
        },
      ],
    });

    const run: ResearchRun = {
      id: "r1",
      projectId: "p1",
      topic: "Ledger",
      mode: "quick",
      status: "running",
      agents: [
        {
          id: "ag1",
          agentDefId: "reddit-complaints",
          name: "Reddit",
          emoji: "😤",
          sourceId: "apify-reddit",
          query: "Ledger problems",
          focus: "complaints",
          status: "done",
          addedAt: new Date().toISOString(),
          result: {
            itemsCount: 1,
            durationMs: 100,
            costEstimateUsd: 0.05,
            items: [
              {
                title: "bricked",
                url: "u1",
                content: "bricked",
                domain: "reddit.com",
                sourceId: "apify-reddit",
              },
            ],
            analysis: {
              keyProblems: ["Firmware bugs"],
              userQuotes: [{ text: "bricked", url: "u1" }],
              patterns: [],
              intensity: 7,
              summary: "firmware bugs reported",
            },
          },
        },
      ],
      estimatedCostUsd: 0.05,
      createdAt: new Date().toISOString(),
    };

    const report = await synthesize(run);
    expect(report.title).toBe("Ledger Complaints Report");
    expect(report.topProblems).toHaveLength(1);
    expect(report.topProblems[0].citedAgentIds).toEqual(["ag1"]);
    expect(report.stats.totalSources).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- synthesizer.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement `synthesizer.ts`**

Create `src/lib/research/synthesizer.ts`:
```ts
import type {
  AgentRunResult,
  PlannedAgent,
  ResearchReport,
  ResearchRun,
  SourceItem,
} from "@/types";

async function callGeminiJSON<T>(prompt: string, maxTokens = 2048): Promise<T | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");
  const model = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) throw new Error(`Gemini call failed (${res.status})`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const raw = (data.candidates?.[0]?.content?.parts?.[0]?.text ?? "").trim();
  let clean = raw;
  if (clean.startsWith("```")) {
    clean = clean.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  }
  try {
    return JSON.parse(clean) as T;
  } catch {
    return null;
  }
}

function truncateItems(items: SourceItem[], perItemMax = 500, totalMax = 15): SourceItem[] {
  return items.slice(0, totalMax).map((i) => ({
    ...i,
    content: i.content.length > perItemMax ? i.content.slice(0, perItemMax) + " …[truncated]" : i.content,
  }));
}

export async function analyzeAgent(
  agent: PlannedAgent,
  items: SourceItem[],
): Promise<AgentRunResult["analysis"] | undefined> {
  if (items.length === 0) return undefined;
  const sample = truncateItems(items);

  const prompt = `You are an analyst. Summarize the user pain points and patterns from these ${sample.length} items.

TOPIC FOCUS: "${agent.focus}"
QUERY: "${agent.query}"

ITEMS (JSON array):
${JSON.stringify(sample, null, 2)}

Return STRICT JSON only:
{
  "keyProblems": ["..."],
  "userQuotes": [ { "text": "...", "url": "...", "author": "optional" } ],
  "patterns": ["..."],
  "intensity": 1-10,
  "summary": "1-2 sentences"
}`;

  const json = await callGeminiJSON<AgentRunResult["analysis"]>(prompt, 1500);
  return json ?? undefined;
}

export async function synthesize(run: ResearchRun): Promise<ResearchReport> {
  const doneAgents = run.agents.filter((a) => a.status === "done" && a.result);
  const totalItems = doneAgents.reduce((n, a) => n + (a.result?.itemsCount ?? 0), 0);
  const totalTimeMs = doneAgents.reduce((n, a) => n + (a.result?.durationMs ?? 0), 0);

  const analyses = doneAgents.map((a) => ({
    agentId: a.id,
    agentName: a.name,
    sourceId: a.sourceId,
    focus: a.focus,
    analysis: a.result?.analysis,
    sampleItems: truncateItems(a.result?.items ?? [], 300, 5),
  }));

  const prompt = `You are a research synthesizer. Merge findings from ${doneAgents.length} agent analyses into a single structured report.

TOPIC: "${run.topic}"
AGENT ANALYSES (JSON):
${JSON.stringify(analyses, null, 2)}

Return STRICT JSON only:
{
  "title": "concise, catchy report title",
  "insights": ["3-6 high-level insights"],
  "topProblems": [
    {
      "problem": "...",
      "intensity": 1-10,
      "mentions": <number>,
      "evidence": "1-2 sentences",
      "quote": "representative user quote (optional)",
      "citedAgentIds": ["agent ids that support this"],
      "citedUrls": ["source urls"]
    }
  ]
}`;

  const json = await callGeminiJSON<{
    title?: string;
    insights?: string[];
    topProblems?: ResearchReport["topProblems"];
  }>(prompt, 2500);

  const title = json?.title ?? run.topic;
  const insights = json?.insights ?? [];
  const topProblems = json?.topProblems ?? [];

  return {
    report: buildMarkdown(title, insights, topProblems, doneAgents),
    title,
    agents: doneAgents.map((a) => ({
      name: a.name,
      emoji: a.emoji,
      sourcesCount: a.result?.itemsCount ?? 0,
      analysis: a.result?.analysis
        ? { intensity: a.result.analysis.intensity, summary: a.result.analysis.summary }
        : undefined,
    })),
    insights,
    topProblems,
    stats: {
      totalSources: totalItems,
      totalTimeMs,
      agentCount: doneAgents.length,
    },
    completedAt: new Date(),
  };
}

function buildMarkdown(
  title: string,
  insights: string[],
  topProblems: ResearchReport["topProblems"],
  doneAgents: PlannedAgent[],
): string {
  const lines: string[] = [];
  lines.push(`# ${title}\n`);
  lines.push(`Synthesized from ${doneAgents.length} agents.\n`);
  if (insights.length > 0) {
    lines.push(`## Key insights\n`);
    for (const i of insights) lines.push(`- ${i}`);
    lines.push("");
  }
  if (topProblems.length > 0) {
    lines.push(`## Top problems\n`);
    for (const p of topProblems) {
      lines.push(`### ${p.problem} (intensity ${p.intensity}/10, ${p.mentions} mentions)`);
      lines.push(p.evidence);
      if (p.quote) lines.push(`> ${p.quote}`);
      lines.push("");
    }
  }
  return lines.join("\n");
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- synthesizer.test.ts`
Expected: 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/research/synthesizer.ts src/lib/research/synthesizer.test.ts
git commit -m "feat(research-v2): add synthesizer (analyze + synthesize)"
```

---

## Task 11: Rewrite `/api/research/plan/route.ts` for v2

**Files:**
- Modify: `src/app/api/research/plan/route.ts` (full rewrite)

- [ ] **Step 1: Replace the file contents**

Replace `src/app/api/research/plan/route.ts` entirely with:

```ts
import { NextRequest, NextResponse } from "next/server";
import { generatePlan } from "@/lib/research/planner";
import { writeRun } from "@/lib/research/run-store";

interface Body {
  projectId: string;
  topic: string;
  context?: string;
  mode?: "quick" | "deep";
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body;
    if (!body.projectId || !body.topic) {
      return NextResponse.json(
        { error: "Missing projectId or topic" },
        { status: 400 },
      );
    }

    const run = await generatePlan({
      projectId: body.projectId,
      topic: body.topic,
      context: body.context,
      mode: body.mode ?? "deep",
    });

    await writeRun(run);

    return NextResponse.json({ run });
  } catch (err) {
    console.error("/api/research/plan error", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: "ok",
    endpoint: "research-v2-plan",
  });
}
```

- [ ] **Step 2: TypeScript check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/app/api/research/plan/route.ts
git commit -m "feat(research-v2): rewrite /api/research/plan for catalog-based planner"
```

---

## Task 12: Create `/api/research/run` + `/api/research/run/[runId]`

**Files:**
- Create: `src/app/api/research/run/route.ts`
- Create: `src/app/api/research/run/[runId]/route.ts`

- [ ] **Step 1: Create the orchestration dispatcher**

Create `src/app/api/research/run/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { readRun, writeRun } from "@/lib/research/run-store";
import { runPlan } from "@/lib/research/orchestrator";
import { analyzeAgent, synthesize } from "@/lib/research/synthesizer";
import { bootstrapSources } from "@/lib/research/sources/bootstrap";
import type { ResearchRun } from "@/types";

bootstrapSources();

interface StartBody {
  action: "start";
  runId: string;
  payload?: { run?: ResearchRun };
}

type Body = StartBody;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body;
    if (!body.runId || !body.action) {
      return NextResponse.json({ error: "Missing runId or action" }, { status: 400 });
    }

    if (body.action !== "start") {
      return NextResponse.json(
        { error: `Action not yet supported in M1: ${body.action}` },
        { status: 501 },
      );
    }

    const run = body.payload?.run ?? (await readRun(body.runId));
    if (!run) {
      return NextResponse.json({ error: `Run not found: ${body.runId}` }, { status: 404 });
    }

    await writeRun(run);

    queueMicrotask(async () => {
      try {
        await runPlan(run, { analyzeAgent, synthesize });
      } catch (err) {
        console.error("runPlan failed", err);
      }
    });

    return NextResponse.json({ accepted: true, runId: run.id });
  } catch (err) {
    console.error("/api/research/run error", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}
```

- [ ] **Step 2: Create the status endpoint**

Create `src/app/api/research/run/[runId]/route.ts`:
```ts
import { NextRequest, NextResponse } from "next/server";
import { readRun } from "@/lib/research/run-store";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ runId: string }> },
) {
  const { runId } = await params;
  if (!runId) {
    return NextResponse.json({ error: "Missing runId" }, { status: 400 });
  }
  const run = await readRun(runId);
  if (!run) {
    return NextResponse.json({ error: `Run not found: ${runId}` }, { status: 404 });
  }
  return NextResponse.json(run);
}
```

- [ ] **Step 3: TypeScript check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/app/api/research/run/
git commit -m "feat(research-v2): add /api/research/run dispatcher + status"
```

---

## Task 13: Update Zustand store for `researchRuns[]` + legacy wrapper

**Files:**
- Modify: `src/store/project-store.ts`

- [ ] **Step 1: Extend the store interface**

Open `src/store/project-store.ts` and add research run actions to the `ProjectState` interface (find the interface starting around line 8 and add these lines before `toggleSidebar`):

```ts
  // Research v2 actions
  createResearchRun: (run: import("@/types").ResearchRun) => void;
  updateResearchRun: (runId: string, patch: Partial<import("@/types").ResearchRun>) => void;
  getResearchRuns: () => import("@/types").ResearchRun[];
  getLatestRun: () => import("@/types").ResearchRun | null;
  wrapLegacyRunIfNeeded: () => void;
```

- [ ] **Step 2: Implement the actions inside the store**

In the same file, inside the `create()` implementation, add these actions after `setResearchReport` and before `setSelectedProblem`:

```ts
      // Research v2 persistence
      createResearchRun: (run) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            const runs = p.researchRuns ?? [];
            return {
              ...p,
              researchRuns: [run, ...runs],
              updatedAt: new Date(),
            };
          }),
        }));
      },

      updateResearchRun: (runId, patch) => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            const runs = (p.researchRuns ?? []).map((r) =>
              r.id === runId ? { ...r, ...patch } : r,
            );
            const latest = runs[0];
            return {
              ...p,
              researchRuns: runs,
              researchReport: latest?.report ?? p.researchReport,
              updatedAt: new Date(),
            };
          }),
        }));
      },

      getResearchRuns: () => {
        const proj = get().getCurrentProject();
        return proj?.researchRuns ?? [];
      },

      getLatestRun: () => {
        const proj = get().getCurrentProject();
        const runs = proj?.researchRuns ?? [];
        return runs.length > 0 ? runs[0] : null;
      },

      wrapLegacyRunIfNeeded: () => {
        const { currentProjectId } = get();
        if (!currentProjectId) return;
        set((state) => ({
          projects: state.projects.map((p) => {
            if (p.id !== currentProjectId) return p;
            if (p.researchRuns && p.researchRuns.length > 0) return p;
            if (!p.researchReport) return p;
            const legacyRun: import("@/types").ResearchRun = {
              id: `legacy_${p.id}`,
              projectId: p.id,
              topic: p.name,
              mode: "deep",
              status: "done",
              agents: [],
              report: p.researchReport,
              estimatedCostUsd: 0,
              createdAt: (p.researchReport.completedAt ?? p.createdAt).toString(),
              completedAt: p.researchReport.completedAt?.toString(),
            };
            return { ...p, researchRuns: [legacyRun] };
          }),
        }));
      },
```

- [ ] **Step 3: TypeScript check**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add src/store/project-store.ts
git commit -m "feat(research-v2): add researchRuns[] to store + legacy wrapper"
```

---

## Task 14: Smoke-test the end-to-end pipeline

**Files:**
- Create: `scripts/smoke-research-v2.mjs`

- [ ] **Step 1: Create smoke script**

Create `scripts/smoke-research-v2.mjs`:
```js
const BASE = process.env.SMOKE_BASE ?? "http://localhost:3000";

async function main() {
  console.log("→ POST /api/research/plan");
  const planRes = await fetch(`${BASE}/api/research/plan`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectId: "smoke_" + Date.now(),
      topic: "Ledger hardware wallet problems",
      mode: "quick",
    }),
  });
  if (!planRes.ok) {
    console.error("plan failed:", planRes.status, await planRes.text());
    process.exit(1);
  }
  const { run } = await planRes.json();
  console.log("✓ plan generated:", run.id, "with", run.agents.length, "agents");

  console.log("→ POST /api/research/run (start)");
  const startRes = await fetch(`${BASE}/api/research/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start", runId: run.id, payload: { run } }),
  });
  if (!startRes.ok) {
    console.error("start failed:", startRes.status, await startRes.text());
    process.exit(1);
  }
  console.log("✓ run started, polling status…");

  const start = Date.now();
  while (Date.now() - start < 5 * 60 * 1000) {
    await new Promise((r) => setTimeout(r, 3000));
    const s = await fetch(`${BASE}/api/research/run/${run.id}`);
    if (!s.ok) {
      console.error("status fetch failed:", s.status);
      continue;
    }
    const current = await s.json();
    console.log(`  status=${current.status}  agents=${current.agents.map((a) => `${a.emoji}${a.status.slice(0, 3)}`).join(" ")}`);
    if (["done", "partial", "failed"].includes(current.status)) {
      console.log("✓ terminal status:", current.status);
      console.log("  topProblems:", current.report?.topProblems?.length ?? 0);
      return;
    }
  }
  console.error("⛔ timed out waiting for run");
  process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 2: Run the dev server in one terminal**

```bash
npm run dev
```

Wait for: `Ready on http://localhost:3000`.

- [ ] **Step 3: Run smoke test in another terminal**

```bash
node scripts/smoke-research-v2.mjs
```

Expected: script generates a plan, starts a run, polls until `done` or `partial`, prints at least 1 `topProblem`.

If `apify-reddit` fails (actor ID wrong, or account quota issue), the script still completes with `status=partial` because the `generic-web` (Tavily) agent should succeed.

- [ ] **Step 4: Commit**

```bash
git add scripts/smoke-research-v2.mjs
git commit -m "chore(research-v2): add smoke-test script"
```

---

## Task 15: Document the M1 state

**Files:**
- Create: `docs/research-v2/milestone-1-done.md`

- [ ] **Step 1: Document what's done and what's missing**

Create `docs/research-v2/milestone-1-done.md`:
```markdown
# Research v2 — Milestone 1 Status

## Shipped in M1

- New types in `src/types/index.ts`: `SourceId`, `AgentDefinition`, `ResearchRun`, `PlannedAgent`, `AgentRunResult`.
- Catalog with 2 agents: `reddit-complaints` (apify-reddit) + `generic-web` (tavily).
- Source abstraction: `SourceModule` interface, registry (`sources/index.ts`), bootstrap.
- `ApifyClient` with polling, timeout, abort.
- `apify-reddit` source module + fixture + tests.
- `tavily` source refactored into `SourceModule` + fixture + tests.
- Filesystem `run-store` with atomic writes, listing, cleanup.
- `planner.ts` (Gemini → draft `ResearchRun`) with fallback.
- `orchestrator.ts` (parallel execution, per-agent isolation).
- `synthesizer.ts` (analyze per agent + synthesize report).
- API routes: `POST /api/research/plan`, `POST /api/research/run`, `GET /api/research/run/[runId]`.
- Zustand store: `researchRuns[]` + legacy wrapper.
- Smoke-test script: `scripts/smoke-research-v2.mjs`.
- Vitest unit tests for every new module.

## Known limits — addressed in M2/M3

- **Only 2 agents / 2 sources.** M2 adds Twitter, YouTube, HN, ProductHunt.
- **No Plan Editor UI.** The current chat-panel still shows `DeepResearch` from v1. M2 introduces `ResearchPlanEditor`.
- **No Tavily fallback when Apify fails.** M2 implements automatic fallback.
- **No re-run / add-agent post-run.** M3.
- **`action: "rerun-agent" | "add-agent" | "cancel"`** stubs return 501; M3 implements them.

## How to verify

1. Run `npm test` — all tests pass.
2. Run `npm run dev` and `node scripts/smoke-research-v2.mjs` — end-to-end success with real Gemini + Apify + Tavily keys.
```

- [ ] **Step 2: Commit**

```bash
git add docs/research-v2/
git commit -m "docs(research-v2): milestone 1 status"
```

---

## Final Verification

- [ ] **All tests pass:** `npm test` → 0 failures.
- [ ] **TypeScript clean:** `npx tsc --noEmit` → 0 errors.
- [ ] **Smoke-test passes:** `node scripts/smoke-research-v2.mjs` (requires `.env.local` with `GEMINI_API_KEY`, `APIFY_API_KEY`, `TAVILY_API_KEY`).
- [ ] **No regression on legacy projects:** open the app, pick an existing project with an old `researchReport`, confirm it still loads without errors.

---

## Self-Review Check (done by the plan author)

- **Spec coverage:**
  - G1 (richer sources) — partially: 1 Apify source + Tavily in M1, rest in M2. ✓ scoped correctly.
  - G2 (editable plans) — data model is ready (ResearchRun editable); UI editor is M2.
  - G3 (iteration) — M3 work.
  - G4 (traceability) — `AgentRunResult.items` preserved + `topProblems.citedAgentIds/citedUrls` typed, synthesizer passes them through.
  - G5 (robustness) — per-agent error handling in orchestrator ✓. Auto-fallback Tavily is M2.
  - G6 (extensible) — catalog + registry pattern in place ✓.
  - G7 (testable) — each module has tests with fixtures ✓.
- **Placeholder scan:** no TBDs / TODOs / "add validation" in the plan.
- **Type consistency:** `AgentRunResult.analysis` used consistently across `synthesizer.ts`, `orchestrator.ts`, and test mocks. `ResearchRun.status` handles all 6 values (`draft`, `running`, `done`, `failed`, `partial`, `cancelled`).

No gaps found that block M1 completion.
