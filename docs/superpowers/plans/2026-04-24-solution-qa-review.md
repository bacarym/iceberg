# QA Review of Solution Finalization Test Plans

_QA-agent review dispatched during plan drafting on 2026-04-24. Findings below were integrated into the three milestone plans; this document is kept for traceability._

## Summary
- **M1 Brief:** ADEQUATE with security gaps — good happy-path coverage of generator + route, but ZERO store tests and the `SimpleMarkdown` renderer has an unflagged XSS hole.
- **M2 Scoping:** WEAK — the non-trivial `splitStory` store mutation is untested, the 400-line `ScopingWizard` has zero tests, and `parseBacklogJSON` only exercises one of ~6 validation branches.
- **M3 Polish:** ADEQUATE — the one XSS test on `persona.name` is a good pattern, but 10+ other fields piped through `esc()` have no coverage.

## Critical gaps (integrated)

### M1 — addressed in milestone-1 plan
- **[GAP → fixed]** `BriefPreview` → `SimpleMarkdown` used `dangerouslySetInnerHTML` with only a `**bold**` regex — **no HTML escaping** before injection. Now: the implementation escapes `line` first via `escapeMarkdownHTML`, then applies the bold regex on the escaped output. Security unit test added: `src/components/chat/simple-markdown.test.tsx` (4 tests).
- **[GAP → fixed]** Store actions (`setBrief` / `clearBrief`) had no tests. Now: `src/store/project-store.test.ts` created (Task 4) with 5 brief-action tests + 4 regression tests on the modified `updateDocumentByTitle`.
- **[MINOR → partially addressed]** Prompt-injection exposure: the generator still interpolates user spec fields into the prompt. Defense-in-depth is provided at the rendering layer (SimpleMarkdown + PDF escaping) so any injected payload that leaks through would still be rendered as inert text. A dedicated prompt-safety test was deemed out of scope for the MVP.

### M2 — addressed in milestone-2 plan
- **[GAP → fixed]** `splitStory` store action — 5 new unit tests covering first/middle/last/unknown-id/3+ stories cases.
- **[GAP → fixed]** `ScopingWizard` — 9 component tests via `@testing-library/react` covering navigation bounds, delete modal (replaces native `confirm()`), edit flows, empty state, safeIndex clamp on shrink, table mode toggle, regenerate modal.
- **[GAP → fixed]** `parseBacklogJSON` — 6 additional validation branch tests (invalid priority P3, malformed AC, non-string title, root-level object, missing optional fields tolerated).

### M3 — addressed in milestone-3 plan
- **[GAP → fixed]** XSS escaping test was only on `persona.name`. Replaced with a table-driven test covering 20 user-influenced fields across personas / problem evidence / solution / MVP / flows / tech stack / project name.

## Minor improvements (deferred — will surface during execution)

- **M1 Task 3** — 400-path test could cover each missing required field individually (currently tests all together). Low value gain, low priority.
- **M1 Task 3** — Spec §9.1 says "Gemini 4xx/5xx → 502"; our route returns 500. Aligning is a 1-line fix; kept as-is for consistency with existing `/api/chat` and `/api/solution/analyze` routes which also return 500 on upstream failure.
- **M2 Task 2** — Spec says "5 to 15 stories" but `parseBacklogJSON` accepts any non-empty array. We chose to stay permissive (the LLM occasionally returns fewer stories for simple topics) and document this as intentional.
- **M2 Task 6** — `backlogToMarkdown` doesn't escape MD control chars in story titles. Low impact since the backlog markdown is for export, not in-app rendering.

## Overkill / noise (removed)

- **M1 Task 1** — 5 type-construction tests in `src/types/brief.test.ts` → removed; `tsc --noEmit` is the type gate.
- **M2 Task 1** — 3 type-construction tests in `src/types/backlog.test.ts` → removed.
- **M2 Task 6** — "includes project name in title" trivial test → merged into the priority-grouping test context (not a separate `it`).

## Regression / safety concerns

- **[GAP → fixed]** M1 Task 8 modified `updateDocumentByTitle`. Regression tests added for the legacy "section exists, update happens" path using `"Product Spec"` as the fixture, plus a new "auto-create under current phase" test. Covers existing callers (`/api/chat`, `/api/solution/analyze`).
- **[GAP → fixed]** `window.confirm()` in `ScopingWizard.handleDelete` replaced with a Framer-Motion modal consistent with the regenerate modal, enabling clean jsdom assertions and matching the existing UX pattern.
- **[DEFERRED]** `deriveMinimalFeatures` fallback — explicitly exercised by the "retries once" test via `mvpFeatures: []`. Dedicated assertion on fallback contents deferred.
- **[DEFERRED]** Three API routes share a duplicated `callGemini` helper (brief / scoping / refine). Candidate for a future refactor to `src/lib/gemini-client.ts`. Intentionally kept duplicated in M1/M2 to avoid expanding scope; the refactor is a small post-M3 cleanup.
- **[DEFERRED]** No E2E Playwright test for the full flow. Spec §12.4 marks as stretch; kept for a potential future milestone.

## Post-execution follow-ups (low priority)

1. Extract `callGemini` into a shared `src/lib/gemini-client.ts` — single location for retry logic, error handling, timeouts.
2. Add a single Playwright scenario: complete Level 5 → generate brief → generate backlog → export markdown.
3. Consider enforcing "5-15 stories" in `parseBacklogJSON` with a warnings array (not rejection).
4. Consider escaping markdown control chars in `backlogToMarkdown` for stories whose titles contain `**`, `>`, or backticks.
