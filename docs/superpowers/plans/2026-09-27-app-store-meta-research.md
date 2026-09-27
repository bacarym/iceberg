# App Store and Meta Ads Implementation Plan

> For agentic workers: use subagent-driven-development for the independent source adapters, with spec and code review before completion.

**Goal:** Replace Hacker News/Product Hunt with App Store and Meta Ads throughout discovery and research.

**Architecture:** Extend the existing SourceModule/catalog contracts; preserve historical source identifiers for stored reports while rejecting retired sources at execution boundaries. Persist explicit country in sourceParamsOverride.

**Tech Stack:** Existing Next.js, TypeScript, Vitest, fetch and ApifyClient; no new dependency.

## 1. Source adapters — delegated ownership

Files: new `src/lib/research/sources/app-store.ts`, `app-store.test.ts`,
`apify-meta-ads.ts`, `apify-meta-ads.test.ts`, and their JSON fixtures only.

- [x] Write failing normalization, country, limits, cancellation and provider-error tests.
- [x] Implement `createAppStoreSource(): SourceModule` with id `app-store`.
  `extraParams.method` is `apps` or `reviews`, `extraParams.country` is the
  ISO country. Search term is `params.query`; maxItems is capped at 50.
  Reviews inspect at most three search results and one recent-review RSS page each.
- [x] Implement `createApifyMetaAdsSource(): SourceModule` with id
  `apify-meta-ads`, using existing ApifyClient and AppScout field mappings.
  `extraParams.country` controls the library country. Actor is
  `APIFY_META_ADS_ACTOR_ID` or `apify/facebook-ads-scraper`.
  Run options include `maxTotalChargeUsd: 0.5`, signal and bounded timeout.
- [x] Pass `npx vitest run src/lib/research/sources/app-store.test.ts src/lib/research/sources/apify-meta-ads.test.ts`.

## 2. Catalog, constraints and UI — primary-agent ownership

- [x] Add the two SourceId members; keep retired identifiers for historical data.
- [x] Replace catalog methods with `app-store-competitors`, `app-store-reviews`,
  `meta-ads-offers`; register only active connectors. Extend cost/name/icon mappings.
- [x] Test rejected retired sources, then enforce active-source checks for plan,
  start/add/rerun and execution without breaking old report validation.
- [x] Test old discovery state, then normalize retired selections back to source
  choice in project serialization and incoming chat context.
- [x] Test source picker with only App Store/Meta; replace old choices using
  existing workspace styles. No layout redesign.
- [x] Extend planner response with `country: string | null`; validate non-null ISO
  country for new sources, copy it into sourceParamsOverride, and require concise
  native-market queries in the planner prompt. Test FR propagation and bad country.
- [x] Explain evidence limits for app-store snapshots and advertiser claims in
  synthesis instructions. Bound platform-only fallback domains.

## 3. Actual verification and review

- [x] Read AppScout credentials without printing them; configure only missing
  local values in gitignored `.env.local`, preserving existing credentials.
- [x] Finish the strengthened voluntary provider test: apps/reviews, five Meta ads, and a real-model
  FR plan constrained to both sources. Save actual output and run costs privately.
- [x] Attempt the browser through the permitted tool. Report a refusal as a
  testing limit; never substitute an indirect browser workaround.
- [x] Obtain independent spec review of integration and resolve its findings; finish the final client review locally after reviewer quota exhaustion (see QA report).
- [x] Run `npm test`, `npx tsc --noEmit`, changed-file ESLint and `npm run build`.
- [x] Finalize the QA report separating live sources, simulated checks and
  browser status. Commit only intended files locally, without publishing.
