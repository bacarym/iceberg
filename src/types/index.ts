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
}

export interface DocumentUpdate {
  sectionId: string;
  content: string;
}

export interface MessageMetadata {
  researchTask?: ResearchTask;
  documentUpdate?: DocumentUpdate;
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
}

export interface ResearchReport {
  report: string;
  title: string;
  agents: Array<{
    name: string;
    emoji: string;
    sourcesCount: number;
    analysis?: {
      intensity: number;
      summary: string;
    };
  }>;
  insights: string[];
  topProblems: ResearchProblem[];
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
  currentPhase: Phase;
  phases: Record<Phase, PhaseStatus>;
  document: Document;
  messages: Message[];
  researchReport?: ResearchReport; // Persisted research report
  solutionState?: SolutionState; // Persisted solution design state
  productSpec?: ProductSpec; // Final product specification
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

