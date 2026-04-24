# Research v2 — Milestone 3 Status

## Shipped in M3

### `rerun-agent` action on `POST /api/research/run`

Previously returned `501`. Now fully implemented:

- Body: `{ action: "rerun-agent", runId, agentId, mode?: "replace" | "keep-previous" }` (default `replace`).
- `404` if run or agent is missing; `409` if the run is still `running` (can't rerun mid-flight).
- `mode: "keep-previous"` — deep-clones the current `PlannedAgent` snapshot into a new optional `run.archivedAgents: PlannedAgent[]` before resetting the live slot. Pure-JSON clone (no util dep).
- `mode: "replace"` — drops the prior result.
- Target agent is reset to `pending`, run status flips to `running`, then `runSingleAgent` is dispatched via `queueMicrotask`. `finalizeRunState` is called after the single-agent promise resolves so the run recomputes `status / actualCostUsd / report / completedAt` exactly like a full run would.

### `add-agent` action on `POST /api/research/run`

- Body: `{ action: "add-agent", runId, agent: PlannedAgent }`.
- `404` on missing run, `409` if run is `running` or if `agent.id` collides with an existing agent.
- Forces `agent.status = "pending"` and `agent.addedAt` if absent.
- Dispatches via the same `runSingleAgent + finalizeRunState` microtask pattern as `rerun-agent`.
- Does **not** validate `agent.agentDefId` against the static catalog — this is the explicit entry point for user-custom agents.

### `userAgentCatalog` in the Zustand store

User-level catalog of `AgentDefinition` objects, persisted through `partialize`:

- State: `userAgentCatalog: AgentDefinition[]` (default `[]`).
- Actions: `saveUserAgent(agent)` (upsert by id), `deleteUserAgent(id)`, `getUserAgentCatalog()`.
- Survives reloads via the existing `iceberg-storage` localStorage slot.

### Cleanup cron for `.runs/*.json`

Good news — the low-level `cleanupStaleRuns(maxAgeMs)` already existed in `run-store.ts`. We just needed a cheap scheduler:

- `src/lib/research/cleanup-scheduler.ts`: `maybeCleanup(ttlMs = 24h)`.
- Debounced: at most one call per hour per process, regardless of request volume.
- Swallows errors via `console.warn` — cleanup is best-effort and never blocks a request.
- Invoked fire-and-forget (`void maybeCleanup()`) at the start of:
  - `POST /api/research/plan`
  - `POST /api/research/run`
  - `GET /api/research/run/[runId]`

### Orchestrator refactor (enabling the above)

- `runOneAgent` (previously private) was renamed and exported as `runSingleAgent(run, agent, hooks)`.
- A new exported `finalizeRunState(run, hooks)` contains the "after-all-agents" logic (success count → status, synthesize, `completedAt`, `actualCostUsd`).
- `runPlan` now composes both: `Promise.all(agents.map(runSingleAgent))` then `finalizeRunState`. Behavior unchanged for the end-to-end start flow.

## Tests added (+11)

- `cleanup-scheduler.test.ts` (3): debounce / TTL passthrough / error swallowing.
- `orchestrator.test.ts` (+4): `runSingleAgent` isolated update / `finalizeRunState` done / partial / failed branches with `synthesize` gating.
- `project-store.test.ts` (+4): `userAgentCatalog` default / insert / upsert-by-id / delete-no-op.

Full suite: **25 test files / 208 tests** (was 23 / 181). `tsc --noEmit` clean. `npm run build` exit 0, 14 routes.

## Known limits / not in scope

- **Coverage metric**: the spec targeted ≥ 70% line coverage on `lib/research/`. Not measured here — we shipped new tests covering the new code paths, but didn't run `vitest --coverage` to get a number. Quick fix when needed: `npx vitest run --coverage src/lib/research/`.
- **`keep-previous` merge semantic**: the spec §7.4 mentions an alternative "append new items, dedupe by URL" for keep-previous. We went with the simpler archive-snapshot model (cleaner schema). Merge semantic can be added later without type change.
- **Smoke E2E**: not added. Manual verification recipe below.

## How to verify

```bash
npm test         # 208 pass
npx tsc --noEmit # clean
npm run build    # exit 0
```

Manual walkthrough:

1. `npm run dev`, complete a full research run on a project.
2. Once it's `done`, hit `POST /api/research/run` with `{ action: "rerun-agent", runId, agentId, mode: "keep-previous" }` via devtools / curl. Poll `GET /api/research/run/[runId]` — the agent flips `pending → running → done`, and `run.archivedAgents` holds the prior snapshot.
3. `POST` with `{ action: "add-agent", runId, agent: { ...new PlannedAgent... } }`. Same flow; the run stays `running` until the new agent finalizes, then recomputes `status`.
4. `saveUserAgent` via store console: `useProjectStore.getState().saveUserAgent({ id: "custom-1", ... })`, reload, confirm persistence.
