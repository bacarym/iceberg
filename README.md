# Iceberg

_Find problems worth solving._

An internal AI product-discovery tool that helps founders validate real user pain points before building. Guided 3-phase workflow:

1. **Discover** — AI coach asks clarifying questions about a topic.
2. **Validate** — multi-source research agents (Reddit, Twitter/X, YouTube, ProductHunt, HN, web) produce a report with prioritized problems, quotes, and actionable solutions.
3. **Solution** — 5-level methodology designs a product spec, then generates either a **Build Brief** (exportable PRD) or a **Scoping Mode** (user-story backlog with Given/When/Then acceptance criteria).

## Stack

Next.js 16 · React 19 · TypeScript 5 · Tailwind 4 · Zustand · Gemini · Tavily · Apify · Vitest.

## Quick start

```bash
npm install
cp .env.local.example .env.local   # if exists — otherwise create .env.local with the keys below
npm run dev                        # http://localhost:3000
```

Required env vars in `.env.local`:

```
GEMINI_API_KEY=...
TAVILY_API_KEY=...
APIFY_API_KEY=...
```

Optional overrides:

```
GEMINI_MODEL=gemini-2.0-flash
APIFY_REDDIT_ACTOR_ID=...
APIFY_TWITTER_ACTOR_ID=...
APIFY_YOUTUBE_ACTOR_ID=...
APIFY_PRODUCTHUNT_ACTOR_ID=...
```

## Scripts

```bash
npm run dev             # dev server
npm run dev:fresh       # dev server with wiped .next
npm run build           # production build
npm run start           # serve built app
npm run lint            # eslint
npm test                # vitest (one-shot)
npm run test:watch      # vitest watch mode
npm run test:ui         # vitest UI
```

## State of the project

See **[`AGENTS.md`](./AGENTS.md)** for the full snapshot: what's shipped, what's not, key files, resume guide for future AI agents.

Recent milestones:
- **Solution Finalization** (M1 Brief + M2 Scoping + M3 Polish) — feature complete.
- **Research v2** (M1 Foundation + M2 Sources + Plan Editor UI) — feature complete; M3 (re-run, custom agents) is the next milestone.

## Documentation

```
docs/
├── research-v2/               # Research v2 milestone status docs
├── solution-finalization/     # Solution Brief + Scoping status docs
└── superpowers/
    ├── specs/                 # Design specs per feature
    └── plans/                 # Task-by-task implementation plans
```
