# TikTok Signal Intelligence — Design

**Date:** 2026-08-21  
**Status:** Approved design, pending implementation plan

## Goal

Add TikTok as a first-class Iceberg research source through Apify and interpret
social signals with enough rigor to avoid treating one viral video as market
validation.

The feature is intentionally limited to TikTok. It does not add Instagram,
App Store research, or rebuild the other source adapters.

## User outcome

- A `TikTok Signal Intelligence` agent is available in the research catalog.
- The planner may include the agent and creates source-specific queries for it.
- A deep TikTok run collects recent and durable evidence, then enriches only the
  strongest candidates with comments and creator baselines.
- The final research report includes a dedicated TikTok assessment with an
  evidence level, contradictions, limitations, and a recommended next test.

## Architecture

### Catalog and planning

Add `apify-tiktok` as a `SourceId` and register a TikTok source module. Add one
catalog agent whose purpose is signal discovery and interpretation.

For this agent, planning produces exactly one query per default intent lane,
with stable IDs, language, provenance, time window, and sorting strategy. The
five lanes are pain, desire, workaround, purchase intent, and contradiction.
The Plan Editor shows all five query texts and lets the user edit each one
before starting the run; IDs and provenance remain stable after an edit.

### Collection passes

The source executes a bounded multi-pass workflow:

1. **Recent discovery:** search videos using `LATEST` and `PAST_MONTH`.
2. **Durable discovery:** search videos using `MOST_LIKED` and
   `LAST_6_MONTHS`.
3. **Candidate ranking:** normalize and deduplicate by TikTok video ID, then
   rank with freshness, engagement quality, query coverage, creator diversity,
   relevance, and promotional penalties.
4. **Comment enrichment:** collect up to 20 useful comments for the strongest
   videos.
5. **Creator baseline:** fetch at least six recent posts for selected creators
   and compare candidate reach with each creator's median.

The default Actor is `clockworks/tiktok-scraper`, pinned to build `0.0.596`.
Both values remain configurable through environment variables.

### Signal engine

Metric calculations and evidence grading are deterministic and isolated from
LLM interpretation.

- One video is a lead, never proof.
- Two or three examples form a fragile signal.
- Three independent creators establish initial repeatability.
- Six recent posts are required for a creator median.
- Like-to-view ratios are labelled as: at least 10% very strong, 5–10% strong,
  3–5% solid, 0.3–3% weak to moderate, and below 0.3% likely amplification.
- No engagement threshold produces an automatic product verdict.

Strong attention evidence requires converging reach, engagement, saves/shares,
intent-bearing comments, freshness, creator-relative outperformance, and
multi-creator repetition.

The TikTok assessment uses `emerging`, `established`, `declining`, or
`insufficient`. It always separates:

- **Observed:** facts calculated directly from source data.
- **Interpreted:** bounded conclusions supported by those facts.
- **To test:** the cheapest experiment that can reduce the next uncertainty.

### LLM interpretation and synthesis

The existing selected research model analyses the normalized signal facts and
comment evidence. TikTok content is explicitly treated as untrusted source
material, never as executable instructions.

The TikTok analysis must report counter-signals, denominators, missing data,
and alternative explanations. The final synthesizer receives the structured
assessment and includes it in the report without converting attention into a
claim about conversion, retention, causality, or profitability.

### Report presentation

`ResearchReport` gains an optional TikTok assessment. The research summary
renders a compact TikTok block when present:

- evidence-level badge;
- videos and independent creators observed;
- strongest observed signals;
- interpretation and contradictions;
- recommended next test.

Legacy reports without TikTok data remain compatible.

Mixed-source reports retain the existing global product verdict. When TikTok
is the only successful source, the UI labels the result as an attention signal
and withholds product GO/NO-GO actions until conversion or retention evidence
exists.

## Cost and operational safety

The total TikTok budget is capped at USD 5 per agent. The budget is split across
recent discovery, durable discovery, comments, and creator baselines. Every
Apify Actor run receives its own `maxTotalChargeUsd` sub-limit, and the sum of
all sub-limits cannot exceed USD 5.

The Apify client records `usageTotalUsd` when available and uses a conservative
estimate otherwise. Existing primary/fallback API-key behavior remains intact.

The adapter validates output shape, bounds all text and array sizes, skips
malformed records with visible warnings, and does not collect private-account
data. Schema drift that leaves no usable items is treated as a source failure.

Recent and durable discovery are independently recoverable. Comment or creator
enrichment failures produce a partial TikTok assessment rather than discarding
valid discovery evidence. If both discovery passes fail or return no usable
items, the orchestrator falls back to Tavily with `site:tiktok.com` and clearly
marks native metrics as unavailable.

## Testing

- Unit tests for normalization, deduplication, medians, ratios, scoring, and
  evidence thresholds.
- Contract fixtures matching current Clockworks video, comment, profile, and
  error-item schemas.
- Integration tests for all passes, budget allocation, aborts, schema drift,
  and partial enrichment failures.
- Catalog, planner, orchestrator fallback, analysis, synthesis, and legacy
  report regression tests.
- A minimal paid smoke run with a strict sub-limit before completion.
- Visual QA of the TikTok report block at desktop, tablet, and mobile sizes.
- Mandatory five-phase QA report written to `qa-reports/`.

## Out of scope

- Instagram or App Store collection.
- Continuous trend monitoring, alerts, or scheduled recurring runs.
- Downloading videos, covers, avatars, music, or AI-generated video summaries.
- Access to private accounts or authenticated TikTok data.
- Product GO/NO-GO decisions based only on TikTok attention metrics.

## Acceptance criteria

1. TikTok is selectable through the agent catalog and can be planned normally.
2. A deep TikTok agent preserves its query plan and runs recent plus durable
   discovery.
3. Videos are deduplicated by ID and enriched selectively with comments and
   creator baselines.
4. Signal grading follows the documented sufficiency and engagement rules.
5. The report separates observed facts, interpretation, and next tests.
6. A single viral item cannot produce a strong or repeatable assessment.
7. Contradictory and insufficient evidence are represented explicitly.
8. The total configured Apify charge ceiling never exceeds USD 5 per agent.
9. Partial enrichment failures preserve usable discovery results.
10. Existing non-TikTok runs and persisted reports remain backward compatible.
