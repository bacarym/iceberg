import type { MessageAttachment } from "@/lib/chat-images";
import type { AppModelId } from "@/lib/llm/models";

export type { MessageAttachment };

// Phase types
export type Phase = "ideation" | "research" | "solution";

export type PhaseStatus = "locked" | "current" | "completed";

export interface PhaseInfo {
  id: Phase;
  name: string;
  description: string;
  icon: string;
  status: PhaseStatus;
}

// Message types
export type MessageRole = "user" | "assistant" | "system";

export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: Date;
  phase: Phase;
  metadata?: MessageMetadata;
  attachments?: MessageAttachment[];
}

export interface DocumentUpdate {
  sectionId: string;
  content: string;
}

export interface MessageMetadata {
  researchTask?: ResearchTask;
  documentUpdate?: DocumentUpdate;
  type?: "bridge" | "research-recap" | "research-plan";
}

// Research types
export type ResearchStatus = "pending" | "running" | "completed" | "error";

export interface ResearchAgent {
  id: string;
  name: string;
  status: ResearchStatus;
  sources: string[];
  flags: string[];
}

export interface ResearchTask {
  id: string;
  question: string;
  status: ResearchStatus;
  agents: ResearchAgent[];
  totalSources: number;
  duration?: number;
  startedAt: Date;
  completedAt?: Date;
  findings?: ResearchFindings;
}

export interface ResearchFindings {
  summary: string;
  keyTakeaways: string[];
  sources: ResearchSource[];
}

export interface ResearchSource {
  title: string;
  url: string;
  snippet: string;
  credibility: "high" | "medium" | "low";
}

// Document types
export interface Document {
  id: string;
  projectName: string;
  createdAt: Date;
  updatedAt: Date;
  sections: DocumentSection[];
}

export interface DocumentSection {
  id: string;
  phase: Phase;
  title: string;
  content: DocumentContent[];
  order: number;
}

export interface DocumentContent {
  id: string;
  type: "text" | "list" | "table" | "quote" | "metric";
  label?: string;
  value: string | string[] | TableData;
  sources?: string[];
}

export interface TableData {
  headers: string[];
  rows: string[][];
}

// Research Report (persisted)
export interface ResearchProblem {
  problem: string;
  intensity: number;
  mentions: number;
  evidence: string;
  quote?: string;
  solutions?: string[]; // Actionable suggestions
  // v2: provenance — which agents / URLs support this problem
  citedAgentIds?: string[];
  citedUrls?: string[];
}

export interface ResearchReport {
  report: string;
  title: string;
  agents: Array<{
    name: string;
    emoji: string;
    sourceId?: SourceId;
    sourcesCount: number;
    analysis?: {
      intensity: number;
      summary: string;
    };
  }>;
  insights: string[];
  topProblems: ResearchProblem[];
  tiktokAssessment?: TikTokAssessment;
  stats: {
    totalSources: number;
    totalTimeMs: number;
    agentCount: number;
  };
  completedAt: Date;
}

// Project types
export interface Project {
  id: string;
  name: string;
  description?: string;
  modelId?: AppModelId;
  currentPhase: Phase;
  phases: Record<Phase, PhaseStatus>;
  document: Document;
  messages: Message[];
  initialRequestSent?: boolean;
  isPlaceholder?: boolean;
  discovery?: DiscoveryState;
  researchReport?: ResearchReport; // DEPRECATED v2 — derived from researchRuns[latest].report
  researchRuns?: ResearchRun[]; // v2: multiple research runs per project
  solutionState?: SolutionState; // Persisted solution design state
  productSpec?: ProductSpec; // Final product specification
  brief?: Brief; // Solution Finalization — generated product brief
  backlog?: Backlog; // Solution Finalization — user story backlog
  createdAt: Date;
  updatedAt: Date;
}

// Solution Design types
export interface LevelDecision {
  level: number;
  decisions: Record<string, string>;
  isComplete: boolean;
  summary: string;
}

export interface SolutionState {
  currentLevel: number;
  levels: LevelDecision[];
  isComplete: boolean;
}

export interface SolutionAnalysis {
  currentLevel: number;
  newDecisions: Record<string, string>;
  contradictions: Array<{
    type: "research" | "previous_decision";
    description: string;
    suggestion: string;
  }>;
  isAllComplete: boolean;
  productSpec: ProductSpec | null;
}

export interface ProductSpec {
  strategy: {
    customer: string;
    problem: string;
    businessModel: string;
    successMetric: string;
  };
  userExperience: {
    trigger: string;
    format: string;
    tracking: string;
  };
  coreMechanics: {
    flow: string;
    logic: string;
    inputs: string;
  };
  resultsAndTrust: {
    display: string;
    trustElements: string;
    alternatives: string;
    cta: string;
  };
  measurement: {
    keyMetrics: string;
    attribution: string;
    roiProof: string;
  };
}

// UI State types
export interface UIState {
  isSidebarCollapsed: boolean;
  isDocumentPanelOpen: boolean;
  activeResearchTask?: string;
}

// ============================================================
// Research v2 types
// Spec: docs/superpowers/specs/2026-04-24-research-v2-catalog-design.md
// ============================================================

export type SourceId =
  | "apify-reddit"
  | "apify-twitter"
  | "apify-youtube"
  | "app-store"
  | "apify-meta-ads"
  // Historical report identifiers; unavailable for new research.
  | "apify-producthunt"
  | "apify-tiktok"
  | "hn-algolia"
  | "tavily";

export interface DiscoveryState {
  stage: "clarifying" | "choosing_sources" | "ready";
  brief: string;
  recommendedSources: SourceId[];
  selectedSources: SourceId[];
  allowWebFallback: boolean;
}

export type AgentCategory =
  | "complaints"
  | "reviews"
  | "discussions"
  | "comparisons";

export type AgentRunStatus =
  | "pending"
  | "running"
  | "done"
  | "error"
  | "skipped";

export interface AgentDefinition {
  id: string;
  name: string;
  emoji: string;
  sourceId: SourceId;
  description: string;
  category: AgentCategory;
  queryTemplate: string;
  sourceParams: Record<string, unknown>;
  intensityWeight: number;
  minResultsToBeUseful: number;
  availableModes?: Array<"quick" | "deep">;
}

export type TikTokIntentLane =
  | "pain"
  | "desire"
  | "workaround"
  | "purchase-intent"
  | "contradiction";

export interface TikTokQueryPlanEntry {
  id: string;
  lane: TikTokIntentLane;
  text: string;
  language: string;
  provenance: "llm" | "catalog";
  recent: {
    sort: "LATEST";
    window: "PAST_MONTH";
  };
  durable: {
    sort: "MOST_LIKED";
    window: "LAST_6_MONTHS";
  };
}

export interface TikTokQueryPlan {
  queries: TikTokQueryPlanEntry[];
}

export type TikTokEvidenceLevel =
  | "emerging"
  | "established"
  | "declining"
  | "insufficient";

export interface TikTokSignalFacts {
  nativeMetricsAvailable: boolean;
  partial: boolean;
  videosObserved: number;
  independentCreators: number;
  commentsObserved: number;
  observed: string[];
  strongestVideoUrls: string[];
  evidenceLevel: TikTokEvidenceLevel;
}

export interface TikTokInterpretation {
  interpreted: string[];
  contradictions: string[];
  limitations: string[];
  toTest: string;
}

export interface TikTokAssessment
  extends TikTokSignalFacts,
    TikTokInterpretation {}

export interface SourceItem {
  title: string;
  url: string;
  content: string;
  author?: string;
  score?: number;
  timestamp?: string;
  domain: string;
  sourceId: SourceId;
  meta?: Record<string, unknown>;
}

export interface AgentRunResult {
  itemsCount: number;
  durationMs: number;
  costEstimateUsd: number;
  items: SourceItem[];
  analysis?: {
    keyProblems: string[];
    userQuotes: Array<{
      text: string;
      url: string;
      author?: string;
      score?: number;
    }>;
    patterns: string[];
    intensity: number;
    summary: string;
    tiktokInterpretation?: TikTokInterpretation;
  };
  tiktokSignalFacts?: TikTokSignalFacts;
  warnings?: string[];
  error?: string;
  fallbackUsed?: SourceId;
}

export interface PlannedAgent {
  id: string;
  agentDefId: string;
  name: string;
  emoji: string;
  sourceId: SourceId;
  query: string;
  focus: string;
  sourceParamsOverride?: Record<string, unknown>;
  tiktokQueryPlan?: TikTokQueryPlan;
  themeId?: string;
  themeTitle?: string;
  status: AgentRunStatus;
  result?: AgentRunResult;
  addedAt: string;
}

export interface ResearchRun {
  id: string;
  projectId: string;
  topic: string;
  context?: string;
  allowedSources?: SourceId[];
  allowWebFallback?: boolean;
  mode: "quick" | "deep";
  // Optional for backward compatibility with runs persisted before model selection.
  modelId?: AppModelId;
  status: "draft" | "running" | "done" | "failed" | "partial" | "cancelled";
  agents: PlannedAgent[];
  // v2 M3: previous results kept when a user re-runs an agent with mode "keep-previous".
  archivedAgents?: PlannedAgent[];
  report?: ResearchReport;
  estimatedCostUsd: number;
  actualCostUsd?: number;
  estimatedDurationSec?: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  error?: string;
}

// ============================================================
// Solution Finalization — Brief + Backlog
// Spec: docs/superpowers/specs/2026-04-24-solution-brief-scoping-design.md
// ============================================================

export interface Persona {
  name: string;
  description: string;
  quote?: string;
  painPoints: string[];
  goals: string[];
}

export interface MvpFeature {
  id: string;
  title: string;
  priority: "P0" | "P1" | "P2";
  description: string;
  userStoryIds?: string[];
}

export interface UserFlow {
  name: string;
  steps: string[];
}

export interface TechStackRecommendation {
  frontend: string;
  backend: string;
  database: string;
  hosting: string;
  thirdPartyApis: string[];
  reasoning: string;
}

export interface Brief {
  id: string;
  projectId: string;
  generatedAt: string;
  executiveSummary: string;
  personas: Persona[];
  problemEvidence: {
    problem: string;
    intensity: number;
    mentions: number;
    quote?: string;
    sources: number;
  };
  solutionOverview: string;
  mvpFeatures: MvpFeature[];
  userFlows: UserFlow[];
  techStack: TechStackRecommendation;
  markdown: string;
}

export interface AcceptanceCriterion {
  id: string;
  given: string;
  when: string;
  then: string;
}

export interface BacklogStory {
  id: string;
  featureId?: string;
  title: string;
  description?: string;
  acceptanceCriteria: AcceptanceCriterion[];
  priority: "P0" | "P1" | "P2";
  estimate?: "XS" | "S" | "M" | "L" | "XL";
}

export interface Backlog {
  id: string;
  projectId: string;
  generatedAt: string;
  stories: BacklogStory[];
}
