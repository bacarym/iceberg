# Iceberg — Setup (local, 2 min)

Internal product-discovery tool. Runs on your machine — projects are saved in your browser (localStorage).

## Prerequisites

- **Node.js 20+** — check with `node --version`. If missing: https://nodejs.org/

API keys are already configured in `.env.local` (shared team setup). You do not need to create your own accounts. The default GPT-5.6 Luna Max model requires `OPENAI_API_KEY`; `GEMINI_API_KEY` is required only when a Gemini model is selected.

## Install & run

```bash
# 1. Unzip the folder, then:
cd iceberg-main

# 2. Install dependencies (one-time, ~1 min)
npm install

# 3. Start the app
npm run dev
```

Open **http://localhost:3000** → click **New project** → start.

## Quick tour

1. **Discover** — AI coach asks clarifying questions about your topic.
2. **Validate** — multi-agent research (Reddit, Twitter, TikTok, YouTube, HN, web) → report with problems, quotes, solutions. Deep mode can run bounded TikTok signal analysis with a USD 5 maximum Apify charge per TikTok agent.
3. **Solution** — 5-level methodology → Build Brief (PDF/Markdown) or Scoping backlog (user stories).

## Project model

- One model is stored per project and powers every AI step.
- GPT-5.6 Luna Max is selected by default.
- Changing the model beside the chat composer applies to the next request.
- A research run keeps the model captured when its plan was created; project changes do not alter active runs, reruns, added agents, analysis, or synthesis.
- Every model request uses a maximum output of 20,000 tokens.
- Provider failures do not trigger an automatic switch to another model provider.

## Troubleshooting

| Problem | Fix |
|---|---|
| `OPENAI_API_KEY is not configured` | Add `OPENAI_API_KEY` to `.env.local` for the default Luna model, then restart `npm run dev`. |
| `GEMINI_API_KEY not set` | Make sure `.env.local` exists in the project root (it ships with the zip). Restart `npm run dev`. |
| Build / cache errors | Run `npm run dev:fresh` |
| Research fails silently | Check the terminal where `npm run dev` is running |
| Stale browser data | DevTools → Application → localStorage → delete `iceberg-storage` |

## Important

- **Do not share this zip publicly** — it contains shared API keys.
- **Do not commit `.env.local`** if you push the code to GitHub.
- Each person has their own projects in their browser — data is not synced between machines.
