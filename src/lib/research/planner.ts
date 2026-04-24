import { AGENT_CATALOG, getAgentById } from "./catalog";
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

async function callGemini(prompt: string, maxTokens = 1500): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");
  const model = process.env.GEMINI_MODEL ?? "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) throw new Error(`Gemini call failed (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

function parseGeminiJSON<T>(raw: string): T | null {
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
  let selections: GeminiSelection[] = [];

  try {
    const raw = await callGemini(prompt);
    const parsed = parseGeminiJSON<{ selected?: GeminiSelection[] }>(raw);
    selections = parsed?.selected ?? [];
  } catch {
    selections = [];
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
