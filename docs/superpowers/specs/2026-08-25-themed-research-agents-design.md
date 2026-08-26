# Themed research sub-agents

Date: 2026-08-25  
Status: draft

## Goal

Before a Validate run starts, Iceberg proposes **themed sub-agents**. Each theme picks and adapts its sources. The user confirms, refuses, or edits in chat. The running and completed UI uses nested cards (Buildpad-style), not the current plan form.

## Decisions

- Themes come first. Sources are chosen **for that theme**, not as a global catalog dump.
- Chat announces the plan. Nested cards sit under that message with **Launch** and **Refuse**.
- Replies in chat can change the plan (drop a theme, add one, change a source). The cards refresh. No query/cost form.
- Each **source agent** (the fetch unit under a theme) has a **max sources** control the user can set. Range **1–1000**. Default is the catalog `maxItems`. The value is stored on `sourceParamsOverride.maxItems` and used by the orchestrator.
- Sources that cannot actually return 1000 items still receive the requested cap and return whatever they can.
- Iceberg icons stay. No illustrated faces. No credits UI.

## Flow

1. User clicks Plan research.
2. Planner returns 3–5 themes. Each theme has a title, a one-line focus, and 1–3 catalog sources with a topic-adapted query and a default `maxItems`.
3. Chat lists the themes. The plan card shows one nested row per theme (title, sources, status Ready, max sources).
4. **Launch** starts the run. **Refuse** discards the draft and returns to idle.
5. A chat reply such as “drop TikTok” or “add a pricing theme” regenerates or patches the draft, then re-renders the cards.
6. While running / done, the same card updates status, source favicons, counts, and duration. Completed research can open the report document.

## Data

- Add `themeId` and `themeTitle` on `PlannedAgent` so the UI can group existing agents.
- `maxItems` is an integer 1–1000. Invalid input snaps into range.
- Cost estimate still uses `maxItems` (already wired). Higher caps cost more; show the estimate on the plan card, not as a separate editor.

## UI

- Outer card: “Research plan” then “Running research” / “Completed research”.
- Inner cards: theme title, status, source marks, **max sources** number field (pre-launch only).
- Chat copy stays short. No raw JSON or markdown tags.

## Out of scope

- Replacing Apify/Tavily modules.
- Per-theme single max that applies to every source at once.
- Keeping the current plan editor form.

## Test

- Planner output groups into themes with adapted queries.
- Max sources rejects 0 and 1001, accepts 1000, and is sent to fetch.
- Launch / Refuse / a modifying chat reply update the draft as specified.
- Completed card does not show the max-sources control.
