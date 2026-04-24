# Research v2 — Milestone 1 Status

## Shipped in M1

- New types in `src/types/index.ts`: `SourceId`, `AgentDefinition`, `ResearchRun`, `PlannedAgent`, `AgentRunResult`, `SourceItem`.
- Catalog with 2 agents: `reddit-complaints` (apify-reddit) + `generic-web` (tavily).
- Source abstraction: `SourceModule` interface, registry (`sources/index.ts`), bootstrap.
- `ApifyClient` with polling, timeout, abort (4 tests).
- `apify-reddit` source module + fixture + 3 tests.
- `tavily` source refactored into `SourceModule` + fixture + 3 tests.
- Filesystem `run-store` with **race-safe** atomic writes (unique tmp suffix + ENOENT tolerance), listing, cleanup (5 tests).
- `planner.ts` (Gemini → draft `ResearchRun`) with fallback (3 tests).
- `orchestrator.ts` (parallel execution, per-agent isolation, status resolution: done/partial/failed) (2 tests).
- `synthesizer.ts` (analyze per agent + synthesize report with citations) (2 tests).
- API routes: `POST /api/research/plan` (rewritten), `POST /api/research/run`, `GET /api/research/run/[runId]`.
- Zustand store: `createResearchRun` / `updateResearchRun` / `getResearchRuns` / `getLatestRun` / `wrapLegacyRunIfNeeded`.
- Smoke-test script: `scripts/smoke-research-v2.mjs`.
- Vitest: **27 research-specific tests passing** out of 141 total across the repo.

## Pre-existing fix bundled

- Race condition in `writeRun`: concurrent writes from the orchestrator's parallel agents collided on the shared `.tmp` path. Fix: unique per-process random suffix + ENOENT tolerance on rename.

## Known limits — addressed in M2/M3 (per spec)

- **Only 2 agents / 2 sources.** M2 adds Twitter, YouTube, HN, ProductHunt.
- **No Plan Editor UI.** The current chat-panel still shows the v1 `DeepResearch` component. M2 introduces `ResearchPlanEditor`.
- **No Tavily fallback when Apify fails.** M2 implements automatic fallback.
- **No re-run / add-agent post-run.** M3.
- **`action: "rerun-agent" | "add-agent" | "cancel"`** stubs return 501; M3 implements them.

## How to verify

1. `npm test` — all tests pass.
2. `npx tsc --noEmit` — no errors.
3. `npm run dev` + `node scripts/smoke-research-v2.mjs` — end-to-end success with real `GEMINI_API_KEY`, `APIFY_API_KEY`, `TAVILY_API_KEY` in `.env.local`.
