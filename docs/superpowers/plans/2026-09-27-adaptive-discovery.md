# Adaptive Discovery Implementation Plan

> For agentic workers: use subagent-driven-development. Follow the approved design at `docs/superpowers/specs/2026-09-27-adaptive-discovery-design.md`.

**Goal:** Replace mandatory qualification questions with adaptive clarification, explicit source choice, and the existing research plan and launch flow.

**Architecture:** A structured discovery response carries the assistant message and current brief, recommendations, and approved sources. The project persists that state. The planner and executor enforce the selected sources, including fallback policy. Existing projects and runs retain compatibility.

**Tech Stack:** Existing Next.js, React, Zustand, model client, research catalog, Vitest; no new dependencies.

## Shared contracts

```ts
interface DiscoveryState {
  stage: "clarifying" | "choosing_sources" | "ready";
  brief: string;
  recommendedSources: SourceId[];
  selectedSources: SourceId[];
  allowWebFallback: boolean;
}
// Project.discovery?: DiscoveryState
// ResearchRun.allowedSources?: SourceId[]
// ResearchRun.allowWebFallback?: boolean
```

New research requests carry `allowedSources` and `allowWebFallback`. Legacy requests without either field keep their original behavior. An explicit empty selection is invalid. New selections default to no web fallback. TikTok remains deep-only. The run's selection is immutable during start/add/rerun; changing selection requires a new plan.

## Tasks

- [x] Research constraints: first add failing tests for selected-only plans, rejected incompatible modes, forbidden additions/start tampering, and disabled fallback. Implement source-selection validation and enforce it in planner, plan route, run validation/execution and synthesis context. Owner: research worker. Files: `src/lib/research/`, `src/app/api/research/`; shared types owned by primary agent.
- [x] Adaptive coaching: first add route tests for clarification, choosing sources, approved sources, negative reply and invalid model state. Extend the existing JSON model call to accept conversational messages/images. Remove mandatory turn counts and text-trigger navigation. Owner: primary agent. Files: `src/lib/llm/client*`, new `src/lib/discovery*`, `src/app/api/chat/*`.
- [x] Persistence and source choice: test project-specific persistence and source form submission. Add `Project.discovery`, store actions, source picker using existing workspace styles and source icons, and wire current brief/selection into plan generation. Keep existing explicit launch. Owner: primary agent. Files: `src/types/index.ts`, `src/store/`, `src/components/chat/`.
- [x] Review: independently check approved behavior against the spec, then review code for regressions and source bypasses. Resolve findings. Both reviews approved; fixes cover obsolete plans, clarification locks, terminal state persistence, cancellation confirmation, and resuming active research after a project switch.
- [x] Initial-request regression: submit the Dashboard exploration text as the first message, including old projects containing only the stock welcome. Persist the submission guard, identify generated placeholders, preserve user quotes, and cover retries/duplicate effects.
- [x] Verification: targeted regressions, `npm test` (68 files / 748 tests; opt-in live test skipped), TypeScript, `npm run build`, and lint on changed files pass. Browser checks were blocked by an unavailable administrator security check; no workaround used. A separate real-provider test confirmed the initial US request, Reddit-only/no-fallback selection, a France correction, a constrained draft plan, and clarification for a vague request (5 real API calls). It did not launch collection or access a browser. See `docs/qa/2026-09-27-discovery-start.md`.

## Behavioral cases

1. Clear US/five-simple-apps request: choose sources without mandatory clarifying turns; no search called.
2. Ambiguous request: useful question; remain in discovery.
3. Source recommendation is not permission: selectedSources stays empty until user chooses/delegates.
4. Explicit source choice, UI or chat: persist current brief, enter research planning; no automatic collection.
5. User changes market/audience: current brief replaces stale first-message topic.
6. "Non, ne lance pas": cannot trigger a phase change by a matching word.
7. Excluded source cannot enter generated/revised/started/extended runs.
8. Failed Reddit source with fallback disabled: no Tavily call; failure is visible.
9. Existing projects, document updates, images, selected model, old runs remain supported.
10. A chat correction updates discovery before revising a plan; an obsolete plan response cannot replace the current scope or be launched.
11. Returning to clarification locks the research phase and hides source confirmation until the scope is clear again.
12. Failed/cancelled runs are persisted as terminal; failed reports are not published. A polling error cannot return to planning until cancellation is confirmed or the real terminal state is recovered.
13. Returning to a project resumes its active run; delayed run updates target their originating project.
14. Dashboard text reaches discovery as a user message; old stock-welcome projects recover, missing URL placeholders do not send a fake request, and initial errors require an explicit retry.

## Delivery

Use branch `fix/adaptive-discovery`; do not push or deploy without the user's explicit publication request. Verification with mocked providers is separate from live model/research verification.
