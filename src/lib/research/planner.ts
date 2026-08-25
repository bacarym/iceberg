import { AGENT_CATALOG, getAgentById } from "./catalog";
import {
  ResearchModelError,
  callResearchModel,
} from "./research-llm-client";
import { resolveAppModelIdStrict } from "@/lib/llm/models";
import { estimateRunCost } from "./cost-estimator";
import { createTikTokQueryPlan } from "./tiktok-query-plan";
import type { ModelImage } from "@/lib/chat-images";
import { screenshotContextNote } from "@/lib/chat-images";
import type {
  PlannedAgent,
  ResearchRun,
  TikTokIntentLane,
} from "@/types";

interface GeneratePlanParams {
  projectId: string;
  topic: string;
  context?: string;
  mode: "quick" | "deep";
  modelId?: unknown;
  images?: ModelImage[];
}

interface GeminiSelection {
  agentDefId: string;
  query: string;
  focus: string;
  tiktokQueries: Array<{
    lane: TikTokIntentLane;
    text: string;
    language: string;
  }> | null;
  sourceParamsOverride?: Record<string, unknown>;
}

interface PlanResponse {
  selected: GeminiSelection[];
}

function availableAgentsFor(mode: GeneratePlanParams["mode"]) {
  return AGENT_CATALOG.filter(
    (agent) => !agent.availableModes || agent.availableModes.includes(mode),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTikTokIntentLane(value: unknown): value is TikTokIntentLane {
  return (
    value === "pain" ||
    value === "desire" ||
    value === "workaround" ||
    value === "purchase-intent" ||
    value === "contradiction"
  );
}

function isTikTokQuery(
  value: unknown,
): value is NonNullable<GeminiSelection["tiktokQueries"]>[number] {
  return (
    isRecord(value) &&
    isTikTokIntentLane(value.lane) &&
    typeof value.text === "string" &&
    typeof value.language === "string"
  );
}

function isGeminiSelection(value: unknown): value is GeminiSelection {
  return (
    isRecord(value) &&
    typeof value.agentDefId === "string" &&
    typeof value.query === "string" &&
    typeof value.focus === "string" &&
    (value.tiktokQueries === null ||
      (Array.isArray(value.tiktokQueries) &&
        value.tiktokQueries.every(isTikTokQuery))) &&
    (value.sourceParamsOverride === undefined ||
      isRecord(value.sourceParamsOverride))
  );
}

function isPlanResponse(value: unknown): value is PlanResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.selected) &&
    value.selected.every(isGeminiSelection)
  );
}

function isSemanticallyValidPlan(value: PlanResponse): boolean {
  const selectedIds = new Set<string>();

  for (const selection of value.selected) {
    if (selectedIds.has(selection.agentDefId)) return false;
    selectedIds.add(selection.agentDefId);

    const definition = getAgentById(selection.agentDefId);
    if (!definition) return false;
    if (definition.sourceId !== "apify-tiktok") {
      if (selection.tiktokQueries !== null) return false;
      continue;
    }
    if (!Array.isArray(selection.tiktokQueries)) return false;
    try {
      createTikTokQueryPlan(selection.tiktokQueries, "llm");
    } catch {
      return false;
    }
  }
  return true;
}

function buildPlanResponseSchema(mode: GeneratePlanParams["mode"]) {
  return {
    type: "object",
    properties: {
      selected: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          properties: {
            agentDefId: {
              type: "string",
              enum: availableAgentsFor(mode).map((agent) => agent.id),
            },
            query: { type: "string" },
            focus: { type: "string" },
            tiktokQueries: {
              type: ["array", "null"],
              minItems: 5,
              maxItems: 5,
              items: {
                type: "object",
                properties: {
                  lane: {
                    type: "string",
                    enum: [
                      "pain",
                      "desire",
                      "workaround",
                      "purchase-intent",
                      "contradiction",
                    ],
                  },
                  text: { type: "string" },
                  language: { type: "string" },
                },
                required: ["lane", "text", "language"],
                additionalProperties: false,
              },
            },
          },
          required: ["agentDefId", "query", "focus", "tiktokQueries"],
          additionalProperties: false,
        },
      },
    },
    required: ["selected"],
    additionalProperties: false,
  } as const;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildPrompt(params: GeneratePlanParams): string {
  const targetCount = params.mode === "quick" ? 3 : 6;
  const catalogSummary = availableAgentsFor(params.mode).map(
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
- "tiktokQueries": null for every non-TikTok agent

For "tiktok-signal-intelligence" only, "tiktokQueries" must contain exactly one
native-language query for each lane: pain, desire, workaround, purchase-intent,
and contradiction. Do not duplicate lanes.

Return STRICT JSON only, no prose, no markdown fences:
{
  "selected": [
    {
      "agentDefId": "<catalog id>",
      "query": "...",
      "focus": "...",
      "tiktokQueries": null
    }
  ]
}`;
}

function mapSelectionToPlannedAgent(sel: GeminiSelection, topic: string): PlannedAgent {
  const chosen = getAgentById(sel.agentDefId);
  if (!chosen) {
    throw new ResearchModelError(
      "The selected model returned an unknown research agent.",
      "invalid_output",
    );
  }
  const query = (sel.query ?? chosen.queryTemplate).replace("{topic}", topic);
  const tiktokQueryPlan =
    chosen.sourceId === "apify-tiktok"
      ? createTikTokQueryPlan(sel.tiktokQueries ?? [], "llm")
      : undefined;
  return {
    id: makeId("ag"),
    agentDefId: chosen.id,
    name: chosen.name,
    emoji: chosen.emoji,
    sourceId: chosen.sourceId,
    query,
    focus: sel.focus ?? chosen.description,
    sourceParamsOverride: sel.sourceParamsOverride,
    tiktokQueryPlan,
    status: "pending",
    addedAt: new Date().toISOString(),
  };
}

export async function generatePlan(params: GeneratePlanParams): Promise<ResearchRun> {
  const modelId = resolveAppModelIdStrict(params.modelId);
  const prompt = `${buildPrompt(params)}${screenshotContextNote(params.images?.length ?? 0)}`;
  const result = await callResearchModel<PlanResponse>({
    modelId,
    prompt,
    schemaName: "research_plan",
    schema: buildPlanResponseSchema(params.mode),
    maxOutputTokens: 3000,
    decode: isPlanResponse,
    validate: isSemanticallyValidPlan,
    images: params.images,
  });
  const selections = result.selected;
  if (!selections?.length) {
    throw new ResearchModelError(
      "The selected model returned an empty research plan.",
      "invalid_output",
    );
  }

  const agents = selections.map((s) => mapSelectionToPlannedAgent(s, params.topic));
  const estimate = estimateRunCost({ agents, mode: params.mode });

  return {
    id: makeId("run"),
    projectId: params.projectId,
    topic: params.topic,
    context: params.context,
    mode: params.mode,
    modelId,
    status: "draft",
    agents,
    estimatedCostUsd: estimate.totalCostUsd,
    estimatedDurationSec: estimate.estimatedDurationSec,
    createdAt: new Date().toISOString(),
  };
}
