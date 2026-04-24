# Research v2 — Milestone 2 Status

## Shipped in M2

### Sources — 4 new `SourceModule` implementations + full registry
- `apify-twitter` — tweets with engagement metrics, truncated title
- `apify-youtube` — videos with transcripts + top comments
- `apify-producthunt` — launches with tagline + comments
- `hn-algolia` — free public API, no Apify

All have JSON fixtures + unit tests covering happy path, edge cases, cost scaling. Bootstrap now registers all 6 sources.

### Catalog — expanded 2 → 8 agents
Full coverage across sources and categories (complaints / reviews / discussions / comparisons). New `findAgentsByCategory` helper. Catalog tests validate schema (queryTemplate has `{topic}`, weights in 0-1, minResults positive).

### Orchestrator — automatic Tavily fallback
- Non-Tavily agent returns zero items → retry via Tavily with `site:` filter
- Non-Tavily agent throws → same fallback
- Tavily agents never self-fallback (no loop)
- `AgentRunResult.fallbackUsed` is set for UI badge display
- Warnings preserved on the result

### UI — Plan Editor + Running (spec §7.1-7.2)
- `ResearchPlanEditor` (State 1): quick/deep toggle, live cost/duration estimate, agent card edit/remove, add-from-catalog modal, regenerate-plan confirmation when user has edited the draft.
- `ResearchRunning` (State 2): polls `/api/research/run/[runId]` every 2s with exponential backoff up to 10s on no-change, per-agent live status, fallback badge, cancel button.

### Cost estimator
`src/lib/research/cost-estimator.ts`: per-source USD/item tables, wall-clock duration assuming parallel execution. Targets the spec §6.5 budgets:
- Quick 3-agent plan: < $0.30 ✓
- Deep 8-agent plan: < $1.50 ✓

### API
- `POST /api/research/run` now supports `action: "cancel"` — marks pending agents as skipped, sets `run.status = "cancelled"`.
- Legacy v1 routes deleted: `/api/research/route.ts`, `/api/research/smart/route.ts`, `/api/research/deep/route.ts`.
- Legacy component removed: `src/components/chat/deep-research.tsx`.

### ChatPanel integration
Replaces the one-shot `DeepResearch` launcher with the new `idle → planning → editor → running → done` flow. Run terminal state (done/partial) triggers `setResearchReport` and appends the markdown to the Document Panel "Research Report" section.

## Known limits — addressed in M3

- No re-run of a single agent post-completion (action: `rerun-agent`). M3.
- No add-agent post-completion (action: `add-agent`). M3.
- No custom-agent form / user catalog persistence. M3.
- No fallback indicator cross-session (fallback state only visible during run and in the persisted `AgentRunResult.fallbackUsed`; post-summary UI could surface it more prominently).

## How to verify

1. `npm test` — all tests pass.
2. `npx tsc --noEmit` — no errors.
3. `npm run dev`:
   - Complete ideation on any project, transition to Research phase.
   - Click "Plan research" → Plan Editor appears with ~6 agents drafted from the catalog.
   - Toggle Quick ↔ Deep → plan regenerates (with confirmation if edited).
   - Edit one agent's query and maxItems → cost estimate live-updates.
   - Click "🚀 Run research" → Running screen shows per-agent progress.
   - Navigate to another page, come back — the run continues; polling resumes.
   - When complete, the `ResearchSummary` appears with the normal flow.
