# Solution Finalization — M1 + M2 + M3 Done

## Shipped

**M1 — Brief**
- Types: `Brief`, `Persona`, `MvpFeature`, `UserFlow`, `TechStackRecommendation`; `Project.brief?`.
- `src/lib/brief-generator.ts` (prompt + parse + markdown serializer) — 11 unit tests.
- `POST /api/solution/brief` — 5 integration tests.
- Zustand store: `setBrief`/`getBrief`/`clearBrief` + regression tests on modified `updateDocumentByTitle`.
- `SolutionFinale` inline fork card.
- `BriefPreview` with XSS-safe `SimpleMarkdown` renderer — 4 component XSS tests.
- ChatPanel integration: card appears when `solutionState.isComplete`.

**M2 — Scoping**
- Types: `Backlog`, `BacklogStory`, `AcceptanceCriterion`; `Project.backlog?`.
- `src/lib/scoping-generator.ts` (draft + refine prompts + 2 parsers) — 18 unit tests.
- `POST /api/solution/scoping` + `POST /api/solution/scoping/refine` — 10 integration tests.
- Store actions: `setBacklog`/`updateStory`/`splitStory`/`deleteStory`/`clearBacklog` — 11 unit tests including `splitStory` off-by-one coverage (first/middle/last/unknown/3+ stories).
- `exportBacklogAsMarkdown` with priority grouping — 4 unit tests.
- `ScopingWizard` component (wizard + table views, modal-based delete replacing `window.confirm`) — 9 component tests.
- ChatPanel integration: wizard renders when `project.backlog` exists; Scoping CTA activated.

**M3 — PDF + Polish**
- `generateBriefPDFHTML` + `exportBriefAsPDF` in `src/lib/export.ts` (print-dialog pattern, no new deps) — 24 unit tests including 20 table-driven XSS tests across all user-influenced fields.
- "Save as PDF" button in `BriefPreview` toolbar.
- Loading skeletons for brief and backlog while generating.
- Error banners with inline Retry buttons.

## Test totals

**119/119 passing**: 11 brief-generator + 5 brief-route + 9 store-brief + 4 SimpleMarkdown XSS + 18 scoping-generator + 4 scoping-route + 6 refine-route + 11 store-backlog + 4 backlog-export + 9 scoping-wizard + 20 PDF-XSS (table-driven) + 4 PDF-HTML shape + 14 legacy (research v2 types + catalog).

## No new runtime deps

`package.json` picked up only `@testing-library/react` and `@testing-library/dom` as devDependencies for component tests. No new runtime dependencies. PDF export uses native `window.print()` via the existing `exportAsPDF` pattern.

## Pre-existing fixes bundled

- Removed orphan markdown block in `src/app/api/solution/analyze/route.ts` (lines 294-389) that was breaking `tsc --noEmit` compilation — leftover from an earlier prompt refactor.
- Removed dead `handleResearchComplete` function in `chat-panel.tsx` that referenced a non-existent `setResearchCompleted`.
- Updated `DeepResearchProps.onResearchComplete` signature to match its call site (added `reportTitle`, `agentCount`, `topProblems`, `insights`).

## How to verify

1. `npm test` → 119 tests pass, 0 failures.
2. `npx tsc --noEmit` → clean.
3. Manual (requires GEMINI_API_KEY in `.env.local`): `npm run dev`, open a project that has completed the Solution phase, click **Export Build Brief** → brief renders in ~15s, test Copy / Download .md / Save as PDF. Click **Enter Scoping Mode** → backlog renders, test navigation / edit / regen AC / split / delete / export markdown.

## Known follow-ups (deferred)

- Extract shared `callGemini` helper into `src/lib/gemini-client.ts` — currently duplicated across `brief/route.ts`, `scoping/route.ts`, `scoping/refine/route.ts`. Low-risk refactor.
- Add a single Playwright E2E scenario for the full flow (spec §12.4 stretch goal).
- Consider enforcing "5-15 stories" range in `parseBacklogJSON` with a warnings array rather than accepting 1+ story silently.
- Escape markdown control chars in `backlogToMarkdown` for story titles that may contain `**`, `>`, or backticks.
