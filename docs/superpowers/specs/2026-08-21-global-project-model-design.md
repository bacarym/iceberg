# Global Project Model — Design

**Date:** 2026-08-21  
**Status:** Approved in chat, pending written-spec review

## Goal

Use one user-selected LLM consistently across the complete Iceberg workflow:
Discover, Validate, Solution/Spec, Build Brief, and Scoping.

The model is selected when a project is created, remains editable beside the
chat composer, and is persisted with the project. GPT-5.6 Luna Max is the
default. Every provider call has a universal 20,000-token output ceiling.

## Current problem

- Model selection currently exists only before research planning.
- The selection is persisted on `ResearchRun`, not `Project`.
- Discover and Solution routes still call Gemini directly.
- `/api/solution/analyze` allows 1,500–2,000 output tokens, ignores
  `MAX_TOKENS`, and can persist visibly truncated text or incomplete analysis.
- Brief, scoping, and welcome routes also bypass the selected research model.

## Product behavior

1. The New Exploration modal includes the existing model catalog.
2. GPT-5.6 Luna Max (`gpt-5.6-luna`) is preselected and marked recommended.
3. `Project.modelId` stores the selected model in localStorage.
4. A compact model menu beside the chat textarea displays and edits the
   project model using familiar LLM-chat interaction patterns.
5. A change applies to the next message and all future generation tasks.
6. An already-running research run keeps its immutable model snapshot.
7. Future research runs snapshot the project's current model.
8. Plan and Running screens keep their read-only model badge.
9. The separate pre-research model selector is removed to prevent two sources
   of truth.

## Model catalog and migration

- Rename the research-only model contract to an application-wide model
  contract while preserving stable IDs.
- Supported IDs remain:
  - `gemini-3.5-flash`
  - `gemini-3.6-flash`
  - `gpt-5.6-luna` (label: GPT-5.6 Luna Max)
- The default changes from `gemini-3.6-flash` to `gpt-5.6-luna`.
- Legacy projects without `modelId` resolve to GPT-5.6 Luna Max.
- Existing `ResearchRun.modelId` values remain unchanged for auditability.

## Provider architecture

Create one provider-neutral LLM client with two public operations:

- `callModelText`: conversational and free-text responses.
- `callModelJson`: schema-validated structured responses.

Both operations:

- accept an allowlisted application model ID;
- route to Gemini or OpenAI;
- set a hard `20_000` maximum output token ceiling;
- normalize provider failures into typed errors;
- detect incomplete/truncated responses;
- retry at most once with the same model and ceiling;
- never return or persist partial output;
- never silently fall back to a different model.

OpenAI requests use the Responses API with maximum reasoning. Gemini requests
use `generateContent`; thinking is disabled only where required to preserve
the user-visible output budget.

## Request data flow

Every generation request carries the validated project model explicitly:

- `/api/chat`
- `/api/research/plan`
- `/api/research/run` through the persisted run snapshot
- `/api/solution/welcome`
- `/api/solution/analyze`
- `/api/solution/brief`
- `/api/solution/scoping`
- `/api/solution/scoping/refine`

The browser is the source of project state because Iceberg has no backend
database. Each API route therefore validates `modelId` against the server-side
catalog instead of trusting arbitrary input.

## Solution analysis

`/api/solution/analyze` keeps its two-step behavior but moves both calls to the
shared client:

1. structured decision extraction through `callModelJson`;
2. conversational response through `callModelText`.

Incomplete JSON no longer falls through to a generic Level 1 state. Incomplete
text is never appended to the conversation. Provider errors return a clear,
retryable API response.

## Error handling

- Unsupported model: HTTP 400.
- Missing selected-provider key: HTTP 503.
- Provider failure or repeated incomplete output: HTTP 502.
- UI keeps the user message, shows a retryable error, and does not add a fake
  assistant response.
- Changing the model while a request is active affects only the next request.

## Testing

- Catalog default, labels, allowlist, and legacy resolution.
- Project creation, persistence, migration, and model updates.
- Composer model menu keyboard and pointer interaction.
- Model forwarding through every generation route.
- Gemini and OpenAI text/JSON payloads with the 20,000-token ceiling.
- Incomplete response retry and no-partial-output guarantees.
- Research-run snapshot immutability after project model changes.
- Solution analysis regression for long structured and conversational output.
- Desktop, tablet, and mobile visual verification of creation and composer UI.

## Out of scope

- Per-message temporary model overrides.
- Automatic cross-provider fallback.
- Changing the model of an active research run.
- Provider pricing controls or per-project spend budgets.
- Server-side project persistence or authentication.

## Acceptance criteria

1. New and legacy projects default to GPT-5.6 Luna Max.
2. The model can be selected at project creation and changed beside the chat
   textarea.
3. The selected project model is used by every subsequent LLM task.
4. Research runs preserve the model with which they started.
5. No provider request exceeds 20,000 output tokens.
6. A response marked incomplete is retried once and never displayed partially.
7. Unsupported models and missing provider keys produce explicit errors.
8. All targeted tests, type checking, linting, build, and visual QA pass.
