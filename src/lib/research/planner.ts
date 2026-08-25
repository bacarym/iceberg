import { AGENT_CATALOG, getAgentById } from "./catalog";
import {
  ResearchModelError,
  callResearchModel,
} from "./research-llm-client";
import { resolveAppModelIdStrict } from "@/lib/llm/models";
import { estimateRunCost } from "./cost-estimator";
import { createTikTokQueryPlan } from "./tiktok-query-plan";
import { clampMaxSources } from "./theme-agents";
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

interface ThemeSourceSelection {
  agentDefId: string;
  query: string;
  focus: string;
  maxItems: number;
  tiktokQueries: Array<{
    lane: TikTokIntentLane;
    text: string;
    language: string;
  }> | null;
}

interface ThemeSelection {
  id: string;
  title: string;
  focus: string;
  sources: ThemeSourceSelection[];
}

interface PlanResponse {
  themes: ThemeSelection[];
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
): value is NonNullable<ThemeSourceSelection["tiktokQueries"]>[number] {
  return (
    isRecord(value) &&
    isTikTokIntentLane(value.lane) &&
    typeof value.text === "string" &&
    typeof value.language === "string"
  );
}

function isThemeSource(value: unknown): value is ThemeSourceSelection {
  return (
    isRecord(value) &&
    typeof value.agentDefId === "string" &&
    typeof value.query === "string" &&
    typeof value.focus === "string" &&
    typeof value.maxItems === "number" &&
    (value.tiktokQueries === null ||
      (Array.isArray(value.tiktokQueries) &&
        value.tiktokQueries.every(isTikTokQuery)))
  );
}

function isThemeSelection(value: unknown): value is ThemeSelection {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.focus === "string" &&
    Array.isArray(value.sources) &&
    value.sources.length >= 1 &&
    value.sources.length <= 3 &&
    value.sources.every(isThemeSource)
  );
}

function isPlanResponse(value: unknown): value is PlanResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.themes) &&
    value.themes.every(isThemeSelection)
  );
}

function isSemanticallyValidPlan(
  value: PlanResponse,
  mode: GeneratePlanParams["mode"],
): boolean {
  const themeIds = new Set<string>();
  const available = new Set(availableAgentsFor(mode).map((agent) => agent.id));

  if (value.themes.length < 2 || value.themes.length > 5) return false;

  for (const theme of value.themes) {
    if (!theme.id.trim() || !theme.title.trim() || themeIds.has(theme.id)) {
      return false;
    }
    themeIds.add(theme.id);

    for (const source of theme.sources) {
      if (!available.has(source.agentDefId)) return false;
      const definition = getAgentById(source.agentDefId);
      if (!definition) return false;
      if (definition.sourceId !== "apify-tiktok") {
        if (source.tiktokQueries !== null) return false;
        continue;
      }
      if (!Array.isArray(source.tiktokQueries)) return false;
      try {
        createTikTokQueryPlan(source.tiktokQueries, "llm");
      } catch {
        return false;
      }
    }
  }
  return true;
}

function buildPlanResponseSchema(mode: GeneratePlanParams["mode"]) {
  return {
    type: "object",
    properties: {
      themes: {
        type: "array",
        minItems: 2,
        maxItems: 5,
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            focus: { type: "string" },
            sources: {
              type: "array",
              minItems: 1,
              maxItems: 3,
              items: {
                type: "object",
                properties: {
                  agentDefId: {
                    type: "string",
                    enum: availableAgentsFor(mode).map((agent) => agent.id),
                  },
                  query: { type: "string" },
                  focus: { type: "string" },
                  maxItems: { type: "integer" },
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
                required: [
                  "agentDefId",
                  "query",
                  "focus",
                  "maxItems",
                  "tiktokQueries",
                ],
                additionalProperties: false,
              },
            },
          },
          required: ["id", "title", "focus", "sources"],
          additionalProperties: false,
        },
      },
    },
    required: ["themes"],
    additionalProperties: false,
  } as const;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildPrompt(params: GeneratePlanParams): string {
  const themeCount = params.mode === "quick" ? "2-3" : "3-5";
  const catalogSummary = availableAgentsFor(params.mode).map(
    (a) =>
      `- id: "${a.id}" | source: ${a.sourceId} | category: ${a.category} | defaultMaxItems: ${typeof a.sourceParams.maxItems === "number" ? a.sourceParams.maxItems : 20} | ${a.description}`,
  ).join("\n");

  return `You are a research strategist. Propose themed sub-agents. Themes come first. Each theme then picks 1-3 catalog sources and adapts the query to that theme.

TOPIC: "${params.topic}"
CONTEXT: "${params.context ?? "none"}"
MODE: ${params.mode} (return ${themeCount} themes)

AVAILABLE AGENTS:
${catalogSummary}

Rules:
- Each theme has a short title, a one-line focus, and 1-3 sources from the catalog.
- Adapt every query to the theme, not a generic dump of the catalog.
- "maxItems" is how many results that source should collect. Use the catalog default unless a theme needs more or less. Range 1-1000.
- "tiktokQueries": null for every non-TikTok agent.
- For "tiktok-signal-intelligence" only, "tiktokQueries" must contain exactly one native-language query for each lane: pain, desire, workaround, purchase-intent, and contradiction. Do not duplicate lanes.

Return STRICT JSON only, no prose, no markdown fences:
{
  "themes": [
    {
      "id": "ghosting",
      "title": "Ghosting and sudden endings",
      "focus": "Where people describe being cut off without explanation",
      "sources": [
        {
          "agentDefId": "reddit-complaints",
          "query": "...",
          "focus": "...",
          "maxItems": 20,
          "tiktokQueries": null
        }
      ]
    }
  ]
}`;
}

function mapSourceToPlannedAgent(
  theme: ThemeSelection,
  source: ThemeSourceSelection,
  topic: string,
): PlannedAgent {
  const chosen = getAgentById(source.agentDefId);
  if (!chosen) {
    throw new ResearchModelError(
      "The selected model returned an unknown research agent.",
      "invalid_output",
    );
  }
  const catalogMax =
    typeof chosen.sourceParams.maxItems === "number"
      ? chosen.sourceParams.maxItems
      : 20;
  const maxItems = clampMaxSources(source.maxItems || catalogMax);
  const query = (source.query ?? chosen.queryTemplate).replace("{topic}", topic);
  const tiktokQueryPlan =
    chosen.sourceId === "apify-tiktok"
      ? createTikTokQueryPlan(source.tiktokQueries ?? [], "llm")
      : undefined;
  return {
    id: makeId("ag"),
    agentDefId: chosen.id,
    name: chosen.name,
    emoji: chosen.emoji,
    sourceId: chosen.sourceId,
    query,
    focus: source.focus ?? chosen.description,
    sourceParamsOverride: {
      ...chosen.sourceParams,
      maxItems,
    },
    tiktokQueryPlan,
    themeId: theme.id,
    themeTitle: theme.title,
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
    validate: (value) => isSemanticallyValidPlan(value, params.mode),
    images: params.images,
  });
  const themes = result.themes;
  if (!themes?.length) {
    throw new ResearchModelError(
      "The selected model returned an empty research plan.",
      "invalid_output",
    );
  }

  const agents = themes.flatMap((theme) =>
    theme.sources.map((source) => mapSourceToPlannedAgent(theme, source, params.topic)),
  );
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
