import { isAppModelId } from "@/lib/llm/models";
import { isValidTikTokQueryPlan } from "@/lib/research/tiktok-query-plan";
import type {
  AgentRunStatus,
  PlannedAgent,
  ResearchRun,
  SourceId,
} from "@/types";
import { isActiveSourceId } from "./source-availability";

const SOURCE_IDS: ReadonlySet<SourceId> = new Set([
  "apify-reddit",
  "apify-twitter",
  "apify-youtube",
  "app-store",
  "apify-meta-ads",
  "apify-producthunt",
  "apify-tiktok",
  "hn-algolia",
  "tavily",
]);

const AGENT_STATUSES: ReadonlySet<AgentRunStatus> = new Set([
  "pending",
  "running",
  "done",
  "error",
  "skipped",
]);

const RUN_STATUSES: ReadonlySet<ResearchRun["status"]> = new Set([
  "draft",
  "running",
  "done",
  "failed",
  "partial",
  "cancelled",
]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isSafeRunId(value: unknown): value is string {
  return (
    isNonEmptyString(value) &&
    /^[a-zA-Z0-9_-]+$/.test(value)
  );
}

export function isResearchMode(
  value: unknown,
): value is ResearchRun["mode"] {
  return value === "quick" || value === "deep";
}

export function isSourceId(value: unknown): value is SourceId {
  return typeof value === "string" && SOURCE_IDS.has(value as SourceId);
}

export function getSourceSelectionValidationError(
  allowedSources: unknown,
  allowWebFallback: unknown,
  mode: ResearchRun["mode"],
  allowRetired = false,
): string | null {
  if (allowWebFallback !== undefined && typeof allowWebFallback !== "boolean") {
    return "allowWebFallback must be a boolean.";
  }
  if (allowedSources === undefined) return null;
  if (
    !Array.isArray(allowedSources) ||
    allowedSources.length === 0 ||
    !allowedSources.every(isSourceId)
  ) {
    return "allowedSources must be a non-empty list of supported research sources.";
  }
  if (new Set(allowedSources).size !== allowedSources.length) {
    return "Selected research sources must be unique.";
  }
  if (!allowRetired && !allowedSources.every(isActiveSourceId)) {
    return "A selected research source is no longer available. Choose available sources and prepare a new plan.";
  }
  if (allowedSources.includes("apify-tiktok") && mode !== "deep") {
    return "TikTok Signal Intelligence is available only in deep mode.";
  }
  return null;
}

export function getAgentSourceSelectionError(
  agent: Pick<PlannedAgent, "sourceId">,
  run: Pick<ResearchRun, "allowedSources">,
): string | null {
  return run.allowedSources !== undefined && !run.allowedSources.includes(agent.sourceId)
    ? `Research agent source ${agent.sourceId} is outside the selected sources.`
    : null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeNumber(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function isNonNegativeInteger(value: unknown): value is number {
  return isNonNegativeNumber(value) && Number.isInteger(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || typeof value === "string";
}

function getTikTokSignalFactsValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "TikTok signal facts must be an object.";
  if (
    typeof value.nativeMetricsAvailable !== "boolean" ||
    typeof value.partial !== "boolean"
  ) {
    return "TikTok signal availability fields must be booleans.";
  }
  for (const field of [
    "videosObserved",
    "independentCreators",
    "commentsObserved",
  ] as const) {
    if (!isNonNegativeInteger(value[field])) {
      return `TikTok signal ${field} must be a non-negative integer.`;
    }
  }
  if (
    !isStringArray(value.observed) ||
    !isStringArray(value.strongestVideoUrls)
  ) {
    return "TikTok signal evidence fields must be string arrays.";
  }
  if (
    value.evidenceLevel !== "emerging" &&
    value.evidenceLevel !== "established" &&
    value.evidenceLevel !== "declining" &&
    value.evidenceLevel !== "insufficient"
  ) {
    return "Unsupported TikTok evidence level.";
  }
  return null;
}

function getTikTokInterpretationValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "TikTok interpretation must be an object.";
  if (
    !isStringArray(value.interpreted) ||
    !isStringArray(value.contradictions) ||
    !isStringArray(value.limitations)
  ) {
    return "TikTok interpretation evidence must use string arrays.";
  }
  if (typeof value.toTest !== "string") {
    return "TikTok interpretation toTest must be a string.";
  }
  return null;
}

function getSourceItemValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "Research result item must be an object.";
  for (const field of ["title", "url", "content", "domain"] as const) {
    if (typeof value[field] !== "string") {
      return `Research result item ${field} must be a string.`;
    }
  }
  if (!isSourceId(value.sourceId)) {
    return "Research result item has an unsupported source.";
  }
  if (!isOptionalString(value.author) || !isOptionalString(value.timestamp)) {
    return "Research result item author and timestamp must be strings.";
  }
  if (value.score !== undefined && !isFiniteNumber(value.score)) {
    return "Research result item score must be a finite number.";
  }
  if (value.meta !== undefined && !isRecord(value.meta)) {
    return "Research result item meta must be an object.";
  }
  return null;
}

function getAgentAnalysisValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "Research agent analysis must be an object.";
  if (
    !isStringArray(value.keyProblems) ||
    !isStringArray(value.patterns) ||
    typeof value.summary !== "string" ||
    !isFiniteNumber(value.intensity)
  ) {
    return "Research agent analysis has invalid summary fields.";
  }
  if (!Array.isArray(value.userQuotes)) {
    return "Research agent analysis userQuotes must be an array.";
  }
  for (const quote of value.userQuotes) {
    if (
      !isRecord(quote) ||
      typeof quote.text !== "string" ||
      typeof quote.url !== "string" ||
      !isOptionalString(quote.author) ||
      (quote.score !== undefined && !isFiniteNumber(quote.score))
    ) {
      return "Research agent analysis has an invalid user quote.";
    }
  }
  if (value.tiktokInterpretation !== undefined) {
    const interpretationError = getTikTokInterpretationValidationError(
      value.tiktokInterpretation,
    );
    if (interpretationError) return interpretationError;
  }
  return null;
}

function getAgentRunResultValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "Research agent result must be an object.";
  if (!isNonNegativeInteger(value.itemsCount)) {
    return "Research agent result itemsCount must be a non-negative integer.";
  }
  if (!isNonNegativeNumber(value.durationMs)) {
    return "Research agent result durationMs must be a non-negative number.";
  }
  if (!isNonNegativeNumber(value.costEstimateUsd)) {
    return "Research agent result costEstimateUsd must be a non-negative number.";
  }
  if (!Array.isArray(value.items)) {
    return "Research agent result items must be an array.";
  }
  for (const item of value.items) {
    const itemError = getSourceItemValidationError(item);
    if (itemError) return itemError;
  }
  if (value.analysis !== undefined) {
    const analysisError = getAgentAnalysisValidationError(value.analysis);
    if (analysisError) return analysisError;
  }
  if (
    value.warnings !== undefined &&
    !isStringArray(value.warnings)
  ) {
    return "Research agent result warnings must be a string array.";
  }
  if (!isOptionalString(value.error)) {
    return "Research agent result error must be a string.";
  }
  if (value.fallbackUsed !== undefined && !isSourceId(value.fallbackUsed)) {
    return "Research agent result fallback source is unsupported.";
  }
  if (value.tiktokSignalFacts !== undefined) {
    const factsError = getTikTokSignalFactsValidationError(
      value.tiktokSignalFacts,
    );
    if (factsError) return factsError;
  }
  return null;
}

function getResearchProblemValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "Research report problem must be an object.";
  if (
    typeof value.problem !== "string" ||
    typeof value.evidence !== "string" ||
    !isFiniteNumber(value.intensity) ||
    !isNonNegativeInteger(value.mentions)
  ) {
    return "Research report problem has invalid core fields.";
  }
  if (!isOptionalString(value.quote)) {
    return "Research report problem quote must be a string.";
  }
  for (const field of [
    "solutions",
    "citedAgentIds",
    "citedUrls",
  ] as const) {
    if (value[field] !== undefined && !isStringArray(value[field])) {
      return `Research report problem ${field} must be a string array.`;
    }
  }
  return null;
}

function getReportAgentValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "Research report agent must be an object.";
  if (typeof value.name !== "string" || typeof value.emoji !== "string") {
    return "Research report agent name and emoji must be strings.";
  }
  if (value.sourceId !== undefined && !isSourceId(value.sourceId)) {
    return "Research report agent source is unsupported.";
  }
  if (!isNonNegativeInteger(value.sourcesCount)) {
    return "Research report agent sourcesCount must be a non-negative integer.";
  }
  if (value.analysis !== undefined) {
    if (
      !isRecord(value.analysis) ||
      !isFiniteNumber(value.analysis.intensity) ||
      typeof value.analysis.summary !== "string"
    ) {
      return "Research report agent analysis is invalid.";
    }
  }
  return null;
}

function isDateLike(value: unknown): boolean {
  return (
    (typeof value === "string" && value.length > 0) ||
    (value instanceof Date && Number.isFinite(value.getTime()))
  );
}

function getResearchReportValidationError(value: unknown): string | null {
  if (!isRecord(value)) return "Research report must be an object.";
  if (typeof value.report !== "string" || typeof value.title !== "string") {
    return "Research report title and report must be strings.";
  }
  if (!Array.isArray(value.agents)) {
    return "Research report agents must be an array.";
  }
  for (const agent of value.agents) {
    const agentError = getReportAgentValidationError(agent);
    if (agentError) return agentError;
  }
  if (!isStringArray(value.insights)) {
    return "Research report insights must be a string array.";
  }
  if (!Array.isArray(value.topProblems)) {
    return "Research report topProblems must be an array.";
  }
  for (const problem of value.topProblems) {
    const problemError = getResearchProblemValidationError(problem);
    if (problemError) return problemError;
  }
  if (!isRecord(value.stats)) {
    return "Research report stats must be an object.";
  }
  if (
    !isNonNegativeInteger(value.stats.totalSources) ||
    !isNonNegativeNumber(value.stats.totalTimeMs) ||
    !isNonNegativeInteger(value.stats.agentCount)
  ) {
    return "Research report stats must be non-negative numbers.";
  }
  if (!isDateLike(value.completedAt)) {
    return "Research report completedAt must be a date string.";
  }
  if (value.tiktokAssessment !== undefined) {
    const factsError = getTikTokSignalFactsValidationError(
      value.tiktokAssessment,
    );
    if (factsError) return factsError;
    const interpretationError = getTikTokInterpretationValidationError(
      value.tiktokAssessment,
    );
    if (interpretationError) return interpretationError;
  }
  return null;
}

export function getPlannedAgentValidationError(
  value: unknown,
): string | null {
  if (!isRecord(value)) return "Research agent must be an object.";
  for (const field of [
    "id",
    "agentDefId",
    "name",
    "emoji",
    "query",
    "focus",
    "addedAt",
  ] as const) {
    if (!isNonEmptyString(value[field])) {
      return `Research agent ${field} must be a non-empty string.`;
    }
  }
  if (!isSourceId(value.sourceId)) {
    return "Unsupported research source.";
  }
  if (
    typeof value.status !== "string" ||
    !AGENT_STATUSES.has(value.status as AgentRunStatus)
  ) {
    return "Unsupported research agent status.";
  }
  if (
    value.sourceParamsOverride !== undefined &&
    !isRecord(value.sourceParamsOverride)
  ) {
    return "Research agent sourceParamsOverride must be an object.";
  }
  if (value.themeId !== undefined && !isNonEmptyString(value.themeId)) {
    return "Research agent themeId must be a non-empty string.";
  }
  if (value.themeTitle !== undefined && !isNonEmptyString(value.themeTitle)) {
    return "Research agent themeTitle must be a non-empty string.";
  }
  if (
    value.tiktokQueryPlan !== undefined &&
    !isValidTikTokQueryPlan(value.tiktokQueryPlan)
  ) {
    return "Research agent TikTok query plan is invalid.";
  }
  if (value.result !== undefined) {
    const resultError = getAgentRunResultValidationError(value.result);
    if (resultError) return resultError;
  }
  return null;
}

export function getResearchRunValidationError(
  value: unknown,
): string | null {
  if (!isRecord(value)) return "Research run must be an object.";
  for (const field of ["id", "projectId", "topic", "createdAt"] as const) {
    if (!isNonEmptyString(value[field])) {
      return `Research run ${field} must be a non-empty string.`;
    }
  }
  if (!isResearchMode(value.mode)) {
    return "Unsupported research mode.";
  }
  const selectionError = getSourceSelectionValidationError(
    value.allowedSources,
    value.allowWebFallback,
    value.mode,
    true,
  );
  if (selectionError) return selectionError;
  if (
    value.modelId !== undefined &&
    !isAppModelId(value.modelId)
  ) {
    return "Unsupported research model.";
  }
  if (
    typeof value.status !== "string" ||
    !RUN_STATUSES.has(value.status as ResearchRun["status"])
  ) {
    return "Unsupported research run status.";
  }
  if (!Array.isArray(value.agents)) {
    return "Research run agents must be an array.";
  }
  for (const agent of value.agents) {
    const error = getPlannedAgentValidationError(agent);
    if (error) return error;
    const selectionError = getAgentSourceSelectionError(agent, {
      allowedSources: value.allowedSources as SourceId[] | undefined,
    });
    if (selectionError) return selectionError;
  }
  if (
    !isNonNegativeNumber(value.estimatedCostUsd)
  ) {
    return "Research run estimatedCostUsd must be a non-negative number.";
  }
  if (
    value.actualCostUsd !== undefined &&
    !isNonNegativeNumber(value.actualCostUsd)
  ) {
    return "Research run actualCostUsd must be a non-negative number.";
  }
  if (
    value.estimatedDurationSec !== undefined &&
    !isNonNegativeNumber(value.estimatedDurationSec)
  ) {
    return "Research run estimatedDurationSec must be a non-negative number.";
  }
  if (value.context !== undefined && typeof value.context !== "string") {
    return "Research run context must be a string.";
  }
  if (value.archivedAgents !== undefined) {
    if (!Array.isArray(value.archivedAgents)) {
      return "Research run archivedAgents must be an array.";
    }
    for (const agent of value.archivedAgents) {
      const error = getPlannedAgentValidationError(agent);
      if (error) return error;
    }
  }
  if (value.report !== undefined) {
    const reportError = getResearchReportValidationError(value.report);
    if (reportError) return reportError;
  }
  for (const field of [
    "startedAt",
    "completedAt",
    "cancelledAt",
    "error",
  ] as const) {
    if (!isOptionalString(value[field])) {
      return `Research run ${field} must be a string.`;
    }
  }
  return null;
}

export function assertValidResearchRun(value: unknown): asserts value is ResearchRun {
  const error = getResearchRunValidationError(value);
  if (error) throw new Error(error);
}

export function assertValidPlannedAgent(
  value: unknown,
): asserts value is PlannedAgent {
  const error = getPlannedAgentValidationError(value);
  if (error) throw new Error(error);
}
