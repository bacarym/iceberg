# Agent Handoff — Iceberg

> **Entry point for any AI agent resuming work on this repo.** Read this first.
> Last updated: 2026-09-27 (evidence-first planning corrected locally; browser verification remains blocked).

---

## What Iceberg is

Internal product-discovery tool (Next.js 16, React 19, TypeScript, Tailwind 4, Zustand + localStorage, Gemini/OpenAI + Tavily/Apify). Helps founders find **problems worth solving** before building:

1. **Discover** (ideation) — AI coach asks clarifying questions about a topic the user is curious about.
2. **Validate** (research) — multi-source agent research (Reddit, Twitter/X, TikTok, YouTube, App Store, Meta Ads, generic web) via Apple public endpoints, Tavily and Apify. Generates a report with top problems, intensities, user quotes, actionable solutions.
3. **Solution** — 5-level guided methodology to design a product based on research findings. Ends with either a **Build Brief** (lean PRD, exportable as Markdown / PDF) or a **Scoping Mode** (MVP features → user stories with Given/When/Then acceptance criteria).

No auth, no backend — single-user / small-team localStorage-based.

---

## Latest local work (2026-09-27)

Planning now starts with evidence-collection methods, not invented opportunity
sectors. Open requests must stay cross-sector in titles, queries and focus;
user-specified topics remain valid scopes. Earlier assistant suggestions/draft
themes are not evidence. The requested number of final ideas is not a quota of
themes to invent. One useful collection group is now allowed. Discovery framing
and final synthesis reinforce this sequence.

The plan editor exposes planned queries, explains that no collection has started,
and offers a regeneration button. An already-open draft needs regeneration to
use the new instructions. Three real Luna planning cases passed (original US
request, revision of premature sectors, user-specified sector). See
`docs/qa/2026-09-27-evidence-first-plan.md` for evidence and verification limits.
Final suite: 837 passing tests with `--maxWorkers=1 --testTimeout=30000`
(the host was overloaded), plus successful TypeScript, changed-file lint and
production build. Browser verification is still blocked; no remote publication.

### App Store and Meta Ads sources

Branch `feat/app-store-meta-research` replaces Hacker News and Product Hunt with
App Store listings/reviews and Meta Ads offers (10 catalog methods, 7 active
sources). Retired identifiers remain readable in old reports but cannot start,
rerun or be added to research. Saved discovery choices containing a retired
source return to source selection without automatically approving replacements.

Market-source agents require an explicit ISO country from the current brief and
short search terms. Each collects at most 50 items. Meta uses AppScout's provider
`apify/facebook-ads-scraper`, with a $0.50 ceiling per actor run; public App Store
search/reviews need no key. AppScout was used read-only; its Apify key was copied
privately into ignored `.env.local`, preserving Iceberg's existing fallback key.
`APIFY_META_ADS_ACTOR_ID` optionally overrides the Meta actor.

Meta opts into a second read of the SAME finished Apify run after 10 seconds to
confirm usage, because the first terminal response may contain preliminary costs.
Failure to confirm yields an explicit estimate. A global cancellable timeout
bounds start/status/dataset requests; remote cancellation is also bounded.
Advertising/developer copy is kept separate from customer quotes. Collection
warnings appear in the final report even if the model omits them.

Design: `docs/superpowers/specs/2026-09-27-app-store-meta-research-design.md`.
Plan: `docs/superpowers/plans/2026-09-27-app-store-meta-research.md`.
Verification details: `docs/qa/2026-09-27-market-sources.md`.
Verified: 835 normal-suite tests, TypeScript, changed-file lint and production
build. Real provider evidence: 3 app listings, 5 reviews, 3 relevant Duolingo
ads from 5 received (2 unrelated recommendations excluded), a France-only draft
plan, and a generated report from 3 real model analyses plus synthesis. The
report test reuses the captured provider data instead of buying another scrape.
Google Play destinations are valid ad targets too; identity must match the exact
package. Raw actor blocks/full descriptions are omitted from model excerpts to
keep research input bounded; normalized metadata and destination links remain.
The live provider suite is opt-in via `ICEBERG_LIVE_MARKET_SOURCES=1`; it includes
one Meta run capped at $0.50 and saves ignored evidence under `qa-reports/`.
Do not confuse these provider/handler tests with browser E2E validation.
No push or production deployment has been performed for this branch.

### Earlier adaptive discovery work

Branch `fix/adaptive-discovery` replaces mandatory qualification turns with a
structured discovery state: clarify only when needed, then choose sources and
prepare the existing research plan. Collection still requires explicit launch.
Corrections in chat update the current brief and invalidate obsolete plans.

`Project.discovery` is optional for old projects. New runs persist `allowedSources`
and `allowWebFallback`; the planner, start/add/rerun validation, and orchestrator
enforce that selection. Web fallback defaults to disabled for selected-source
runs and stays on the chosen platform when enabled. Legacy runs without those
fields retain their old behavior. TikTok remains deep-only with one agent.

Design and delivery notes: `docs/superpowers/specs/2026-09-27-adaptive-discovery-design.md`.
Implementation plan: `docs/superpowers/plans/2026-09-27-adaptive-discovery.md`.
The Dashboard exploration text now becomes the first user message. Old projects
containing only the stock welcome recover from their title; `initialRequestSent`
prevents duplicate submissions/retries and `isPlaceholder` marks automatic URL
fallback names. User messages quoting the old welcome remain visible.

Verified locally: 68 test files / 748 tests, TypeScript, production build, changed-file lint.
Independent spec and quality reviews approved. Active runs resume after project
switches; cancelled/failed runs persist their terminal state and failed reports
are not published. Polling recovery waits for confirmed cancellation.
The opt-in `src/app/api/chat/discovery.live.test.ts` is skipped in the normal suite.
A separate real-provider test confirmed the US request, Reddit-only selection
without web fallback, a France correction, a draft plan constrained to Reddit,
and clarification for a vague request (5 real API calls in the final run).
It executes the chat handler in-process and makes genuine OpenAI requests; it
does not test a browser or launch collection. Evidence is saved locally to the
gitignored `qa-reports/live-discovery.json`; keys are in private, gitignored
`.env.local`. No remote publication. Browser access is denied because an
administrator security check is unavailable; do not bypass that restriction.
Exact results and response excerpts: `docs/qa/2026-09-27-discovery-start.md`.

## Previous state (snapshot 2026-08-21)

**All green:**

- **`npm test`** → 46 files, 501 tests pass.
- **`npx tsc --noEmit`** → clean.
- **`npm run build`** → exit 0 in ~8s. 14 routes compiled.

**Branch:** `fix/chat-apify-resilience` (local work in progress).

**Commits in this session** (newest → oldest; full history via `git log --oneline -25`):

```
4205cd3 fix(solution): enforce 5-15 stories in parseBacklogJSON + escape markdown in backlogToMarkdown
5f5763b refactor(solution): extract shared lib/gemini-client, dedupe 3 solution routes
c44379e feat(research-v2): M3 — rerun-agent + add-agent actions, userAgentCatalog, cleanup cron
09ea4bf docs(agents): add server restart gotchas
878ca75 docs: add AGENTS.md handoff + replace Next.js boilerplate README
a4b532e test(research-v2): fix hn-algolia assertion typo
c6b5313 chore(research-v2): remove unused destructured vars after DeepResearch removal
5f54271 docs(research-v2): M2 status doc
587e4c7 chore(research-v2): M2 — delete legacy v1 routes + DeepResearch component
cc1450a feat(research-v2): M2 — Plan Editor + Running UIs + cost estimator + cancel action
e3e1c82 feat(research-v2): M2 — auto-fallback to Tavily on primary empty/error
bac797f feat(research-v2): M2 sources — twitter, youtube, producthunt, hn-algolia + full catalog
d2ce81e test(solution): fix Response body reuse in retry-fail mocks
a85df90 feat(research-v2): M1 API routes + store + smoke test + status doc
7447dcc feat(research-v2): planner, orchestrator, synthesizer + race-safe run-store
0e4bf4b feat(research-v2): ApifyClient, run-store, apify-reddit + tavily source modules
cbe3138 feat(research-v2): add agent catalog + SourceModule interface + registry
c3ff771 feat(solution-polish): M3 — PDF export + loading skeletons + done doc
f5354a3 feat(solution-scoping): M2 UI — ScopingWizard + ChatPanel integration
20cc72d feat(solution-scoping): backend + store for Scoping Mode
1716502 feat(solution-brief): M1 UI — SolutionFinale + XSS-safe BriefPreview
...
```

---

## What shipped in this session

### Track B — Solution Finalization (M1 + M2 + M3 — FEATURE COMPLETE)

Spec: `docs/superpowers/specs/2026-04-24-solution-brief-scoping-design.md`
Plans: `docs/superpowers/plans/2026-04-24-solution-{brief,scoping,polish}-milestone-{1,2,3}.md`
QA review integrated: `docs/superpowers/plans/2026-04-24-solution-qa-review.md`
Status: `docs/solution-finalization/milestones-done.md`

- **Types** (`src/types/index.ts`): `Brief`, `Persona`, `MvpFeature`, `UserFlow`, `TechStackRecommendation`, `AcceptanceCriterion`, `BacklogStory`, `Backlog`; `Project.brief?` and `Project.backlog?`.
- **Generators** (`src/lib/`): `brief-generator.ts` (prompt + strict-JSON parse + deterministic markdown serializer), `scoping-generator.ts` (draft + refine prompts + parsers for `regenerate-ac` / `split` / `refine-title`).
- **API routes**: `POST /api/solution/brief`, `POST /api/solution/scoping`, `POST /api/solution/scoping/refine` — each with Gemini call + one retry on invalid JSON + strict schema guards.
- **Store actions** (`src/store/project-store.ts`): `setBrief`/`getBrief`/`clearBrief`, `setBacklog`/`updateStory`/`splitStory`/`deleteStory`/`clearBacklog`; plus enhanced `updateDocumentByTitle` that auto-creates missing sections (with regression tests for legacy callers).
- **Components** (`src/components/chat/`):
  - `solution-finale.tsx` — fork card with two CTAs, adaptive layout when one artifact exists.
  - `brief-preview.tsx` + exported `SimpleMarkdown` — **XSS-safe** markdown renderer (escapes raw HTML before applying bold regex — see `simple-markdown.test.tsx`). Toolbar: Copy / Download .md / Save as PDF / Regenerate.
  - `scoping-wizard.tsx` — wizard + table modes, inline AC editing, **modal-based** delete (replaces native `window.confirm`), regen-AC / split / delete story actions with loading states.
- **Export helpers** (`src/lib/export.ts`): `backlogToMarkdown`, `exportBacklogAsMarkdown`, `generateBriefPDFHTML`, `exportBriefAsPDF` (uses native `window.print()` pattern — no new deps).
- **ChatPanel wiring**: loading skeletons during generation, error banners with inline Retry, brief mirrored into Document Panel as "Build Brief" section.

### Track A — Research v2 (M1 + M2 — FEATURE COMPLETE)

Spec: `docs/superpowers/specs/2026-04-24-research-v2-catalog-design.md`
Plan M1: `docs/superpowers/plans/2026-04-24-research-v2-milestone-1.md`
Status M1: `docs/research-v2/milestone-1-done.md`
Status M2: `docs/research-v2/milestone-2-done.md`

- **Catalog + types** (`src/lib/research/catalog.ts` + `src/types/index.ts`): 8 agents / 5 sources + 1 fallback.
- **Source modules** (`src/lib/research/sources/`):
  - `apify-client.ts` — shared polling/timeout/abort client.
  - `apify-reddit.ts`, `apify-twitter.ts`, `apify-youtube.ts`, `apify-producthunt.ts`, `hn-algolia.ts`, `tavily.ts`.
  - `index.ts` (registry) + `bootstrap.ts` + per-source fixtures and tests under `__fixtures__/`.
- **Orchestration** (`src/lib/research/`): `planner.ts`, `orchestrator.ts` (parallel exec + auto-fallback to Tavily on empty/error from primary source), `synthesizer.ts`, `run-store.ts` (race-safe filesystem persistence at `.runs/` — gitignored).
- **Routes**: `POST /api/research/plan`, `POST /api/research/run` (actions: `start` / `rerun-agent` / `add-agent` / `cancel`), `GET /api/research/run/[runId]`.
- **UI**: Plan Editor + Running UI + cost estimator.
- **Cleanup**: **legacy v1 routes deleted** (`/api/research`, `/api/research/smart`, `/api/research/deep`) and old `DeepResearch` component removed.

### Unchanged from before this session

- `/api/chat`, `/api/solution/analyze`, `/api/solution/welcome` — provider-neutral coach routes driven by the project model.
- `Phase` type stays `"ideation" | "research" | "solution"` — **no new phase added** (Build deliverables live inline at end of Solution phase, per spec Approach 1).

---

### Track A — Research v2 (M3 — FEATURE COMPLETE, shipped this session)

Status: `docs/research-v2/milestone-3-done.md`

- **`rerun-agent` action** on `POST /api/research/run` — replace (default) or keep-previous (deep-clones the prior `PlannedAgent` into `run.archivedAgents: PlannedAgent[]`). 404/409 guards, fire-and-forget via microtask.
- **`add-agent` action** on `POST /api/research/run` — duplicate-id rejection, forces `status:"pending"` + `addedAt`. Same microtask pattern. No catalog validation (explicit support for user custom agents).
- **Orchestrator refactor**: `runOneAgent` (private) → exported `runSingleAgent`; new exported `finalizeRunState(run, hooks)` reused by `runPlan` + single-agent paths.
- **`userAgentCatalog`** in the Zustand store — `saveUserAgent` / `deleteUserAgent` / `getUserAgentCatalog`, persisted via `partialize`.
- **Cleanup cron** — `src/lib/research/cleanup-scheduler.ts` exports `maybeCleanup(ttlMs = 24h)`. Debounced to max 1/h per process, errors swallowed. Invoked from `/research/{plan,run,run/[runId]}` handlers.
- **Types**: added `archivedAgents?: PlannedAgent[]` on `ResearchRun`.

### Track B — Solution follow-ups (shipped this session)

- **Provider-neutral solution routes** — analyze, welcome, brief, scoping, and scoping-refine use `callModelText` or `callModelJson` from `src/lib/llm/client.ts`. They receive the project model explicitly and share the universal 20,000-token maximum output.
- **5-15 stories enforcement** — `parseBacklogJSON` returns `null` outside `[5, 15]`; failure falls through to the existing retry + friendly-error path.
- **Markdown escape** — `backlogToMarkdown` now escapes `\ ` `` ` `` `* _ # > [ ] | ~` in story `title` / `description` and AC `given` / `when` / `then`. `projectName` passes through unchanged.

### Deep TikTok Signal Intelligence (implemented locally)

- **Catalog + planning:** deep-only `tiktok-signal-intelligence` agent with an editable five-lane query plan (pain, desire, workaround, purchase intent, contradiction).
- **Collection:** bounded recent discovery, durable discovery, comment enrichment, and creator-baseline passes through `clockworks/tiktok-scraper`.
- **Cost safety:** per-pass `maxTotalChargeUsd` values sum to a hard USD 5 ceiling per TikTok agent; actual Apify usage is captured when available.
- **Interpretation:** deterministic evidence grading (`emerging`, `established`, `declining`, `insufficient`) stays separate from bounded LLM interpretation.
- **Cancellation:** cancelling a research run aborts active local scopes and requests remote Apify actor cancellation.
- **Presentation:** mixed-source reports retain the global product verdict; TikTok-only reports are explicitly labeled as attention evidence, not product validation.

### Global project model (implemented locally)

- **One project-level model:** `Project.modelId` drives Discover, research, Solution, Build Brief, and Scoping.
- **Default:** legacy and new projects resolve to GPT-5.6 Luna Max (`gpt-5.6-luna`).
- **Composer behavior:** selecting a model beside the chat composer affects the next request and future work.
- **Research snapshot:** a plan persists its model on `ResearchRun`; active runs, reruns, added agents, analysis, and synthesis keep that value even if the project model changes.
- **Provider contract:** all model requests use a universal 20,000-token maximum output and never fall back automatically to another provider.

## What's NOT shipped (known limits / next candidates)

Both Research v2 and Solution Finalization are feature-complete. Optional follow-ups only.

### Research v2 — optional polish

- **Coverage metric**: spec targeted ≥ 70% line coverage on `lib/research/`. Not measured — run `npx vitest run --coverage src/lib/research/` to get a number and backfill tests if needed.
- **`keep-previous` merge semantic**: spec §7.4 mentions an "append new items, dedupe by URL" alternative. We shipped the simpler archive-snapshot model. Merge variant can be added later without schema change.
- **Smoke E2E** — not added. `docs/research-v2/milestone-3-done.md` has a manual verification recipe.

### Solution Finalization — optional

- Playwright E2E scenario (complete Level 5 → generate brief → export .md) — stretch goal tagged in QA review.
- Spec §9.1 "Gemini 4xx/5xx → 502" mismatch with our `500` — kept for consistency with `/api/chat` and `/api/solution/analyze`. Revisit when standardizing error codes repo-wide.

### Non-goals (not planned, don't start without user OK)

- No authentication, no multi-user, no backend DB (kept localStorage-only).
- No Jira/Linear/Notion direct API push (users export markdown and import manually).
- No PDF server-side rendering (print-dialog pattern is the approach).
- No wireframe generation / GTM / pricing sections in the brief — future deliverable types.

---

## How to develop

```bash
# Dev
npm run dev              # http://localhost:3000
npm run dev:fresh        # wipes .next first — use after deleting routes or on stale-cache errors

# Quality gates
npm test                 # 501 tests, ~6s
npx tsc --noEmit         # type check, ~3s
npm run build            # prod build, ~7.6s

# Env required in .env.local (gitignored):
#   OPENAI_API_KEY=...              (required for the default GPT-5.6 Luna Max model)
#   GEMINI_API_KEY=...              (required when a Gemini model is selected)
#   TAVILY_API_KEY=...
#   APIFY_API_KEY=...              (required for apify-* sources)
#   APIFY_API_KEY_FALLBACK=...     (optional, safe start-only failover)
#   APIFY_REDDIT_ACTOR_ID=...      (optional overrides per source)
#   APIFY_TWITTER_ACTOR_ID=...
#   APIFY_YOUTUBE_ACTOR_ID=...
#   APIFY_META_ADS_ACTOR_ID=apify/facebook-ads-scraper
#   APIFY_TIKTOK_ACTOR_ID=clockworks/tiktok-scraper
#   APIFY_TIKTOK_ACTOR_BUILD=0.0.596
```

The `.runs/` directory is created on demand by the research orchestrator and is gitignored.

The project model applies to every AI task. Research plans snapshot it per run
for planning, per-agent analysis, reruns, added agents, and final synthesis.
Supported IDs are `gemini-3.5-flash`, `gemini-3.6-flash`,
`gemini-3.7-flash`, `gpt-5.6-sol` (OpenAI), `gpt-5.6-terra` (Terra Max),
`gpt-5.6-luna` (default, maximum reasoning), and `gpt-5.6-luna-ultra`.
Model retries stay on the selected
provider; there is no automatic cross-provider fallback.

### ⚠️ Server restart gotchas

Next.js Turbopack + our setup has a few sharp edges. Restart (and sometimes wipe `.next`) when:

- **You changed `.env.local`** — Next only reads env at startup; changes to `GEMINI_API_KEY`, `OPENAI_API_KEY`, `TAVILY_API_KEY`, `APIFY_API_KEY`, `APIFY_API_KEY_FALLBACK`, actor-ID overrides, or `APIFY_TIKTOK_ACTOR_BUILD` need a dev-server restart to take effect. Running routes keep using the old values otherwise.
- **You deleted or renamed an API route** — stale type artifacts in `.next/dev/types/validator.ts` still reference the deleted path and break `npm run build`. We hit this exactly when v1 research routes were deleted. Fix: `rm -rf .next && npm run build` (or `npm run dev:fresh` for dev).
- **You changed `next.config.ts`, `tailwind.config.ts`, `postcss.config.mjs`, `tsconfig.json`, or `vitest.config.ts`** — restart required (HMR doesn't reload these).
- **You added a new route file** under `src/app/api/` — usually HMR picks it up, but a restart is safer on first add.
- **`.runs/` cleanup** — the debounced cleanup scheduler removes runs older than 24 hours when research handlers receive traffic. No restart is needed.
- **`localStorage` schema changed** (e.g., a new field on `Project`) — the app is defensive (optional fields everywhere), but if a legacy project is crashing the UI, tell the user to clear site data in devtools OR open a fresh project. No code-level migration is written.
- **Build error mentions a missing module in `.next/dev/`** — always the stale-artifacts issue. `rm -rf .next && npm run build`.

**Rule of thumb:** if in doubt after any structural change (route deletion, env change, config edit), just `rm -rf .next && npm run dev:fresh`. It's cheap (~2s cold start + 1.6s first compile) and rules out cache issues.

---

## Key file map

```
src/
├── app/
│   ├── api/
│   │   ├── chat/route.ts                          # provider-neutral conversational coach
│   │   ├── research/
│   │   │   ├── plan/route.ts                      # v2 planner (catalog-aware)
│   │   │   ├── run/route.ts                       # v2 dispatcher (start/rerun-agent/add-agent/cancel)
│   │   │   └── run/[runId]/route.ts               # v2 status polling
│   │   └── solution/
│   │       ├── analyze/route.ts                   # 5-level analyzer (extracts decisions + next question)
│   │       ├── welcome/route.ts                   # intro message
│   │       ├── brief/route.ts                     # NEW — build brief generator
│   │       ├── scoping/route.ts                   # NEW — backlog generator
│   │       └── scoping/refine/route.ts            # NEW — single-story refinement
│   ├── app/[projectId]/page.tsx                   # main app shell
│   ├── dashboard/page.tsx                         # project list (entry point — internal tool, no auth)
│   └── page.tsx                                   # redirect → /dashboard
├── components/
│   ├── chat/
│   │   ├── chat-panel.tsx                         # orchestrates phase UIs + solution finalization block
│   │   ├── research-plan-editor.tsx               # v2 plan editor UI
│   │   ├── research-running.tsx                   # v2 running progress UI
│   │   ├── research-summary.tsx                   # existing, shows top problems post-research
│   │   ├── solution-finale.tsx                    # NEW — fork card at end of Level 5
│   │   ├── brief-preview.tsx                      # NEW — renders brief + exports (incl. SimpleMarkdown XSS-safe renderer)
│   │   └── scoping-wizard.tsx                     # NEW — wizard + table modes for backlog
│   ├── document/                                  # document panel
│   ├── sidebar/                                   # phase navigation
│   └── ui/icons.tsx                               # Icons object backed by lucide-react
├── lib/
│   ├── llm/models.ts                              # global model catalog and Luna default
│   ├── llm/client.ts                              # provider-neutral Gemini/OpenAI client
│   ├── gemini-client.ts                           # legacy Gemini-only compatibility helper
│   ├── brief-generator.ts                         # brief prompt + JSON parser + markdown serializer
│   ├── scoping-generator.ts                       # backlog prompt + parsers; enforces 5-15 stories
│   ├── export.ts                                  # markdown/PDF export helpers (escapes markdown in backlog)
│   ├── research/
│   │   ├── catalog.ts                             # AGENT_CATALOG (8 agents)
│   │   ├── planner.ts                             # selected model → ResearchRun draft
│   │   ├── orchestrator.ts                        # runSingleAgent + finalizeRunState + runPlan; Tavily fallback
│   │   ├── synthesizer.ts                         # per-agent analyze + final synthesis
│   │   ├── run-store.ts                           # race-safe FS persistence + cleanupStaleRuns
│   │   ├── cleanup-scheduler.ts                   # debounced maybeCleanup() invoked from research handlers
│   │   └── sources/
│   │       ├── types.ts, index.ts, bootstrap.ts   # SourceModule + registry
│   │       ├── apify-client.ts                    # shared polling/timeout/abort
│   │       ├── apify-{reddit,twitter,youtube,producthunt}.ts
│   │       ├── hn-algolia.ts
│   │       ├── tavily.ts
│   │       └── __fixtures__/                      # real-shape test fixtures
│   └── utils.ts
├── store/
│   └── project-store.ts                           # Zustand + localStorage; brief/backlog + userAgentCatalog
└── types/
    └── index.ts                                   # single source of truth; ResearchRun.archivedAgents
```

---

## How to resume

If you're a new agent (or future-me) picking this up:

1. Read this file.
2. `git status` and `git log --oneline -10` — confirm no uncommitted work and where we are.
3. `npm test && npx tsc --noEmit && npm run build` — confirm everything still green (should be 501 tests pass).
4. Both Research v2 and Solution Finalization are feature-complete. The **Not shipped** section above lists optional polish (coverage metric, merge-semantic variant of keep-previous rerun, Playwright E2E). Ask the user what's next if unclear.
5. If starting a substantial new feature, run the brainstorming flow (`docs/superpowers/specs/`) first, don't jump to code.

## How to talk to the user

- Works in French primarily; responses in French are natural.
- Is pragmatic about token budget — prefers inline execution of simple tasks over dispatching subagents for everything.
- Values concision: big bullet summaries > long prose.
- Uses `skip` on questions they don't want to answer — interpret that as "just pick something reasonable and continue".
- Tends to break up commands that take > ~30s into background-run-with-poll patterns.

---

## Guardrails

- **Never** push to a remote without explicit user request (no remote configured today anyway).
- **Never** add an npm dependency unless strictly necessary (the session goal was zero new deps and it held).
- **Never** delete docs / plans / specs unless the user explicitly asks.
- **Always** keep tests green before committing a feature change.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
