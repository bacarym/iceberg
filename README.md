# Iceberg

_Find problems worth solving._

An internal AI product-discovery tool that helps founders validate real user pain points before building. Guided 3-phase workflow:

1. **Discover** — AI coach asks clarifying questions about a topic.
2. **Validate** — multi-source research agents (Reddit, Twitter/X, TikTok, YouTube, ProductHunt, HN, web) produce a report with prioritized problems, quotes, and actionable solutions.
3. **Solution** — 5-level methodology designs a product spec, then generates either a **Build Brief** (exportable PRD) or a **Scoping Mode** (user-story backlog with Given/When/Then acceptance criteria).

## Stack

Next.js 16 · React 19 · TypeScript 5 · Tailwind 4 · Zustand · Gemini · OpenAI · Tavily · Apify · Vitest.

## Quick start

```bash
npm install
cp .env.local.example .env.local   # if exists — otherwise create .env.local with the keys below
npm run dev                        # http://localhost:3000
```

Required env vars in `.env.local` for the default setup:

```
OPENAI_API_KEY=...  # required by the default GPT-5.6 Luna Max model
TAVILY_API_KEY=...
APIFY_API_KEY=...
```

Optional overrides:

```
GEMINI_API_KEY=...  # required when a Gemini model is selected
APIFY_API_KEY_FALLBACK=...
APIFY_REDDIT_ACTOR_ID=...
APIFY_TWITTER_ACTOR_ID=...
APIFY_YOUTUBE_ACTOR_ID=...
APIFY_PRODUCTHUNT_ACTOR_ID=...
APIFY_TIKTOK_ACTOR_ID=clockworks/tiktok-scraper
APIFY_TIKTOK_ACTOR_BUILD=0.0.596
```

TikTok Signal Intelligence is available in Deep mode. It runs bounded recent,
durable, comment, and creator-baseline passes, with an aggregate Apify charge
ceiling of USD 5 per TikTok agent. The report keeps observed metrics separate
from AI interpretation and treats TikTok-only findings as attention evidence,
not product validation.

Each project stores one model for Discover, research planning and execution,
Solution, Build Brief, and Scoping. GPT-5.6 Luna Max is the default. Changing
the model beside the chat composer affects the next request and future work.
An active research run keeps the model snapshot persisted when its plan was
created, including reruns and added agents.

All model requests use a universal maximum output of 20,000 tokens. A failed
model request is never switched automatically to another provider; retries
stay on the selected model. Supported model IDs:

- `gemini-3.5-flash`
- `gemini-3.6-flash`
- `gemini-3.7-flash`
- `gpt-5.6-sol` (OpenAI flagship)
- `gpt-5.6-terra` (Terra Max)
- `gpt-5.6-luna` (default) with maximum reasoning effort
- `gpt-5.6-luna-ultra` (uses the Luna API model)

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
- **Research v2** (M1 Foundation + M2 Sources + M3 re-run/custom agents) — feature complete.

## Documentation

```
docs/
├── research-v2/               # Research v2 milestone status docs
├── solution-finalization/     # Solution Brief + Scoping status docs
└── superpowers/
    ├── specs/                 # Design specs per feature
    └── plans/                 # Task-by-task implementation plans
```
