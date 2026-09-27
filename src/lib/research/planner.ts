import { AGENT_CATALOG, getAgentById } from "./catalog";
import {
  ResearchModelError,
  callResearchModel,
} from "./research-llm-client";
import { resolveAppModelIdStrict } from "@/lib/llm/models";
import { estimateRunCost } from "./cost-estimator";
import {
  createCatalogTikTokQueryPlan,
  createTikTokQueryPlan,
} from "./tiktok-query-plan";
import { isMarketCountry, isMarketSource, limitSourceItems } from "./source-availability";
import { getSourceSelectionValidationError } from "./validation";
import type { ModelImage } from "@/lib/chat-images";
import { screenshotContextNote } from "@/lib/chat-images";
import type {
  PlannedAgent,
  ResearchRun,
  SourceId,
  TikTokIntentLane,
} from "@/types";

interface GeneratePlanParams {
  projectId: string;
  topic: string;
  context?: string;
  mode: "quick" | "deep";
  modelId?: unknown;
  images?: ModelImage[];
  allowedSources?: SourceId[];
  allowWebFallback?: boolean;
}

interface ThemeSourceSelection {
  agentDefId: string;
  query: string;
  focus: string;
  maxItems: number;
  country?: string | null;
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

function availableAgentsFor(
  mode: GeneratePlanParams["mode"],
  allowedSources?: SourceId[],
) {
  return AGENT_CATALOG.filter(
    (agent) =>
      (!agent.availableModes || agent.availableModes.includes(mode)) &&
      (allowedSources === undefined || allowedSources.includes(agent.sourceId)),
  );
}

function isTikTokOnlySelection(allowedSources?: SourceId[]): boolean {
  return allowedSources?.length === 1 && allowedSources[0] === "apify-tiktok";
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
    (value.country === undefined || value.country === null || typeof value.country === "string") &&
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
  allowedSources?: SourceId[],
): boolean {
  const themeIds = new Set<string>();
  const available = new Set(
    availableAgentsFor(mode, allowedSources).map((agent) => agent.id),
  );
  let tiktokAgentCount = 0;

  const minimumThemes = isTikTokOnlySelection(allowedSources) ? 1 : 2;
  if (value.themes.length < minimumThemes || value.themes.length > 5) return false;

  for (const theme of value.themes) {
    if (!theme.id.trim() || !theme.title.trim() || themeIds.has(theme.id)) {
      return false;
    }
    themeIds.add(theme.id);

    for (const source of theme.sources) {
      if (!available.has(source.agentDefId)) return false;
      const definition = getAgentById(source.agentDefId);
      if (!definition) return false;
      if (isMarketSource(definition.sourceId) && (
        !isMarketCountry(source.country) || !source.query.trim() ||
        source.query.length > 160 || source.query.trim().split(/\s+/).length > 12
      )) return false;
      if (definition.sourceId !== "apify-tiktok") {
        if (source.tiktokQueries !== null) return false;
        continue;
      }
      tiktokAgentCount += 1;
      if (tiktokAgentCount > 1) return false;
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

function buildPlanResponseSchema(
  mode: GeneratePlanParams["mode"],
  allowedSources?: SourceId[],
) {
  return {
    type: "object",
    properties: {
      themes: {
        type: "array",
        minItems: isTikTokOnlySelection(allowedSources) ? 1 : 2,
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
                    enum: availableAgentsFor(mode, allowedSources).map(
                      (agent) => agent.id,
                    ),
                  },
                  query: { type: "string" },
                  focus: { type: "string" },
                  maxItems: { type: "integer" },
                  country: { type: ["string", "null"] },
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
                  "country",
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
  const themeCount = isTikTokOnlySelection(params.allowedSources)
    ? "1"
    : params.mode === "quick" ? "2-3" : "3-5";
  const availableAgents = availableAgentsFor(params.mode, params.allowedSources);
  const catalogSummary = availableAgents.map(
    (a) =>
      `- id: "${a.id}" | source: ${a.sourceId} | category: ${a.category} | defaultMaxItems: ${typeof a.sourceParams.maxItems === "number" ? a.sourceParams.maxItems : 20} | ${a.description}`,
  ).join("\n");
  const exampleTikTokQueries = availableAgents[0].sourceId === "apify-tiktok"
    ? createCatalogTikTokQueryPlan(params.topic).queries.map(
        ({ lane, text, language }) => ({ lane, text, language }),
      )
    : null;

  return `You are a research strategist. Propose themed sub-agents. Themes come first. Each theme then picks 1-3 catalog sources and adapts the query to that theme.

TOPIC: "${params.topic}"
CONTEXT: "${params.context ?? "none"}"
MODE: ${params.mode} (return ${themeCount} themes)
${params.allowedSources ? `SELECTED SOURCES: ${params.allowedSources.join(", ")}` : ""}

AVAILABLE AGENTS:
${catalogSummary}

Rules:
- Each theme has a short title, a one-line focus, and 1-3 sources from the catalog.
- Use only available agents. Represent every selected source at least once across the plan; choose relevant methods without forcing every catalog method.
- Use the latest clarified objective and corrections in CONTEXT to shape the themes, geography, audience, constraints, and requested deliverable. An open exploration can cover multiple opportunities without narrowing to one product.
- Adapt every query to the theme, not a generic dump of the catalog.
- For App Store and Meta Ads, query must be a concise searchable phrase (1-8 words, at most 160 characters), such as an app category, problem keyword or brand. Put research instructions in focus, never in query. Use the market's language.
- When a specific app website is supplied, prefer its domain for Meta Ads to avoid homonyms; never invent a website. Domain queries and quoted phrases use exact-phrase search.
- For App Store and Meta Ads, country MUST be an uppercase ISO 3166-1 alpha-2 code from the latest brief (France = FR, United States = US, United Kingdom = GB). Use US only if no country is specified. For multi-country research, create separate agents per country. For other sources, country must be null.
- App Store and Meta Ads allow at most 50 results per agent. App Store reviews read recent reviews from up to three relevant apps. Ads are advertiser claims, not verified customer testimonials or proof of profitability.
- "maxItems" is how many results that source should collect. Use the catalog default unless a theme needs more or less. Range 1-1000.
- "tiktokQueries": null for every non-TikTok agent.
${availableAgents.some((agent) => agent.sourceId === "apify-tiktok") ? '- Include at most one "tiktok-signal-intelligence" agent in the whole plan. Its "tiktokQueries" must contain exactly one native-language query for each lane: pain, desire, workaround, purchase-intent, and contradiction. Do not duplicate lanes.' : ""}

Return STRICT JSON only, no prose, no markdown fences:
{
  "themes": [
    {
      "id": "ghosting",
      "title": "Ghosting and sudden endings",
      "focus": "Where people describe being cut off without explanation",
      "sources": [
        {
          "agentDefId": "${availableAgents[0].id}",
          "query": "...",
          "focus": "...",
          "maxItems": 20,
          "country": ${isMarketSource(availableAgents[0].sourceId) ? '"US"' : "null"},
          "tiktokQueries": ${JSON.stringify(exampleTikTokQueries)}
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
  const maxItems = limitSourceItems(chosen.sourceId, source.maxItems || catalogMax);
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
      ...(isMarketSource(chosen.sourceId) ? { country: source.country } : {}),
    },
    tiktokQueryPlan,
    themeId: theme.id,
    themeTitle: theme.title,
    status: "pending",
    addedAt: new Date().toISOString(),
  };
}

export async function generatePlan(params: GeneratePlanParams): Promise<ResearchRun> {
  const selectionError = getSourceSelectionValidationError(
    params.allowedSources,
    params.allowWebFallback,
    params.mode,
  );
  if (selectionError) throw new Error(selectionError);
  const modelId = resolveAppModelIdStrict(params.modelId);
  const prompt = `${buildPrompt(params)}${screenshotContextNote(params.images?.length ?? 0)}`;
  const result = await callResearchModel<PlanResponse>({
    modelId,
    prompt,
    schemaName: "research_plan",
    schema: buildPlanResponseSchema(params.mode, params.allowedSources),
    maxOutputTokens: 3000,
    decode: isPlanResponse,
    validate: (value) =>
      isSemanticallyValidPlan(value, params.mode, params.allowedSources),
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
  const representedSources = new Set(agents.map((agent) => agent.sourceId));
  const missingSources = params.allowedSources?.filter(
    (source) => !representedSources.has(source),
  );
  if (missingSources?.length) {
    throw new ResearchModelError(
      `The research plan is missing selected sources: ${missingSources.join(", ")}. Please regenerate the plan.`,
      "invalid_output",
    );
  }
  const estimate = estimateRunCost({ agents, mode: params.mode });

  return {
    id: makeId("run"),
    projectId: params.projectId,
    topic: params.topic,
    context: params.context,
    mode: params.mode,
    ...(params.allowedSources !== undefined
      ? { allowedSources: [...params.allowedSources] }
      : {}),
    ...(params.allowedSources !== undefined || params.allowWebFallback !== undefined
      ? { allowWebFallback: params.allowWebFallback ?? false }
      : {}),
    modelId,
    status: "draft",
    agents,
    estimatedCostUsd: estimate.totalCostUsd,
    estimatedDurationSec: estimate.estimatedDurationSec,
    createdAt: new Date().toISOString(),
  };
}
