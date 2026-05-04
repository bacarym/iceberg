import { AGENT_CATALOG, getAgentById } from "./catalog";
import { callGemini } from "@/lib/gemini-client";
import type { AgentDefinition, PlannedAgent, ResearchRun } from "@/types";

interface GeneratePlanParams {
  projectId: string;
  topic: string;
  context?: string;
  mode: "quick" | "deep";
}

interface GeminiSelection {
  agentDefId: string;
  query: string;
  focus: string;
  sourceParamsOverride?: Record<string, unknown>;
}

const COST_PER_AGENT_ROUGH_USD = 0.1;

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function parseGeminiJSON<T>(raw: string): T | null {
  if (!raw) return null;
  let clean = raw.trim();
  if (clean.startsWith("```")) {
    clean = clean.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  }
  try {
    return JSON.parse(clean) as T;
  } catch {
    return null;
  }
}

function buildPrompt(params: GeneratePlanParams): string {
  const targetCount = params.mode === "quick" ? 3 : 6;
  const catalogSummary = AGENT_CATALOG.map(
    (a) =>
      `- id: "${a.id}" | source: ${a.sourceId} | category: ${a.category} | ${a.description}`,
  ).join("\n");

  return `You are a research strategist. Pick agents from the provided catalog to investigate the topic.

TOPIC: "${params.topic}"
CONTEXT: "${params.context ?? "none"}"
MODE: ${params.mode} (select ~${targetCount} agents)

AVAILABLE AGENTS:
${catalogSummary}

For each selected agent, formulate:
- "query": a specific search query adapted to the topic (use the agent's template as inspiration)
- "focus": a single-line description of what this agent should look for

Return STRICT JSON only, no prose, no markdown fences:
{
  "selected": [
    { "agentDefId": "<catalog id>", "query": "...", "focus": "..." }
  ]
}`;
}

function fallbackPlan(): GeminiSelection[] {
  return [
    {
      agentDefId: "reddit-complaints",
      query: "{topic} problems complaints",
      focus: "Reddit complaints (fallback plan)",
    },
    {
      agentDefId: "generic-web",
      query: "{topic} problems site:-reddit.com",
      focus: "Generic web complaints (fallback plan)",
    },
  ];
}

function mapSelectionToPlannedAgent(sel: GeminiSelection, topic: string): PlannedAgent {
  const def = getAgentById(sel.agentDefId) ?? getAgentById("generic-web");
  const chosen = def as AgentDefinition;
  const query = (sel.query ?? chosen.queryTemplate).replace("{topic}", topic);
  return {
    id: makeId("ag"),
    agentDefId: chosen.id,
    name: chosen.name,
    emoji: chosen.emoji,
    sourceId: chosen.sourceId,
    query,
    focus: sel.focus ?? chosen.description,
    sourceParamsOverride: sel.sourceParamsOverride,
    status: "pending",
    addedAt: new Date().toISOString(),
  };
}

export async function generatePlan(params: GeneratePlanParams): Promise<ResearchRun> {
  const prompt = buildPrompt(params);
  const apiKey = process.env.GEMINI_API_KEY;
  let selections: GeminiSelection[] = [];

  if (apiKey) {
    // Same retry pattern as the synthesizer: first attempt without strict-hint,
    // retry with strict-hint if the model wraps the JSON in prose. Thinking
    // budget disabled for structured output (otherwise gemini-2.5-flash eats
    // its own output token budget).
    for (const [strictHint, tokens] of [[false, 3000], [true, 6000]] as const) {
      try {
        const raw = await callGemini({
          apiKey,
          prompt,
          maxOutputTokens: tokens,
          temperature: 0.4,
          responseMimeType: "application/json",
          strictHint,
          thinkingBudget: 0,
        });
        const parsed = parseGeminiJSON<{ selected?: GeminiSelection[] }>(raw);
        if (parsed?.selected && parsed.selected.length > 0) {
          selections = parsed.selected;
          break;
        }
      } catch (err) {
        console.error(`[planner] Gemini call failed (strictHint=${strictHint}):`, err);
      }
    }
  }

  if (selections.length === 0) {
    selections = fallbackPlan();
  }

  const agents = selections.map((s) => mapSelectionToPlannedAgent(s, params.topic));
  const estimatedCostUsd = agents.length * COST_PER_AGENT_ROUGH_USD;

  return {
    id: makeId("run"),
    projectId: params.projectId,
    topic: params.topic,
    context: params.context,
    mode: params.mode,
    status: "draft",
    agents,
    estimatedCostUsd,
    createdAt: new Date().toISOString(),
  };
}
