import { NextRequest, NextResponse } from "next/server";
import {
  parseConversationMessages,
  screenshotContextNote,
} from "@/lib/chat-images";
import {
  ModelClientError,
  callModelJson,
  callModelText,
} from "@/lib/llm/client";
import {
  DEFAULT_APP_MODEL_ID,
  isAppModelId,
  type AppModelId,
} from "@/lib/llm/models";
import {
  lastUserMessageText,
  resolveChatDocuments,
  SAVE_DOCUMENT_PROMPT,
} from "@/lib/chat-document-updates";
import type { ProductSpec } from "@/types";

// Types for solution design
interface LevelDecision {
  level: number;
  decisions: Record<string, string>;
  isComplete: boolean;
  summary: string;
}

interface SolutionState {
  currentLevel: number;
  levels: LevelDecision[];
  isComplete: boolean;
}

interface ResearchContext {
  selectedProblem?: {
    problem: string;
    intensity: number;
    evidence: string;
    quote?: string;
    solutions?: string[];
    mentions?: number;
  };
  researchReport?: {
    title: string;
    fullReport?: string; // Complete Markdown report
    topProblems: Array<{
      problem: string;
      intensity: number;
      evidence: string;
      quote?: string;
      solutions?: string[];
    }>;
    insights: string[];
    agents?: Array<{
      name: string;
      sourcesCount: number;
      analysis?: {
        intensity: number;
        summary: string;
      };
    }>;
    stats?: {
      totalSources: number;
      totalTimeMs: number;
      agentCount: number;
    };
  };
}

type LevelNumber = 1 | 2 | 3 | 4 | 5;
type ConversationPhase =
  | "intro"
  | "starting_level_1"
  | "in_level"
  | "completing_level"
  | "all_complete";

interface AnalysisLevelStatus {
  complete: boolean;
  decisions: Record<string, string>;
}

interface SolutionAnalysis {
  conversationPhase: ConversationPhase;
  currentLevel: LevelNumber;
  levelStatus: Record<`${LevelNumber}`, AnalysisLevelStatus>;
  newDecisions: Record<string, string>;
  userAskedForRecommendation: boolean;
  needsChallenge: boolean;
  levelJustCompleted: LevelNumber | null;
  contradictions: Array<{
    type: "research" | "previous_decision";
    description: string;
    suggestion: string;
  }>;
  nextQuestion: {
    level: LevelNumber;
    question: string;
    reasoning: string;
  };
  isAllComplete: boolean;
  productSpec: ProductSpec | null;
}

interface AnalyzeRequestBody {
  messages: unknown;
  currentState: SolutionState | null;
  researchContext: ResearchContext;
  modelId?: unknown;
  productSpec?: unknown;
  briefMarkdown?: unknown;
}

const DECISION_FIELDS = [
  "customer_type",
  "paying_customer",
  "problem_to_solve",
  "what_software_cannot_solve",
  "business_model",
  "success_metric",
  "trigger_timing",
  "trigger_description",
  "product_format",
  "tracking_approach",
  "privacy_consideration",
  "interaction_type",
  "number_of_steps",
  "key_inputs",
  "decision_logic",
  "core_flow_description",
  "results_display",
  "trust_elements",
  "disagreement_handling",
  "alternative_exploration",
  "call_to_action",
  "cta_description",
  "key_metrics",
  "attribution_model",
  "roi_proof_method",
  "iteration_plan",
] as const;

type DecisionField = (typeof DECISION_FIELDS)[number];
type NullableDecisions = Record<DecisionField, string | null>;

const DECISION_LEVEL_BY_FIELD: Record<DecisionField, LevelNumber> = {
  customer_type: 1,
  paying_customer: 1,
  problem_to_solve: 1,
  what_software_cannot_solve: 1,
  business_model: 1,
  success_metric: 1,
  trigger_timing: 2,
  trigger_description: 2,
  product_format: 2,
  tracking_approach: 2,
  privacy_consideration: 2,
  interaction_type: 3,
  number_of_steps: 3,
  key_inputs: 3,
  decision_logic: 3,
  core_flow_description: 3,
  results_display: 4,
  trust_elements: 4,
  disagreement_handling: 4,
  alternative_exploration: 4,
  call_to_action: 4,
  cta_description: 4,
  key_metrics: 5,
  attribution_model: 5,
  roi_proof_method: 5,
  iteration_plan: 5,
};

interface WireAnalysisLevelStatus {
  complete: boolean;
  decisions: NullableDecisions;
}

interface WireSolutionAnalysis {
  conversationPhase: ConversationPhase;
  currentLevel: LevelNumber;
  levelStatus: Record<`${LevelNumber}`, WireAnalysisLevelStatus>;
  newDecisions: NullableDecisions;
  userAskedForRecommendation: boolean;
  needsChallenge: boolean;
  levelJustCompleted: LevelNumber | null;
  contradictions: SolutionAnalysis["contradictions"];
  nextQuestion: SolutionAnalysis["nextQuestion"];
  isAllComplete: boolean;
  productSpec: ProductSpec | null;
}

function strictObject(properties: Record<string, unknown>) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

const NULLABLE_STRING_SCHEMA = { type: ["string", "null"] };
const DECISIONS_SCHEMA = strictObject(
  Object.fromEntries(
    DECISION_FIELDS.map((field) => [field, NULLABLE_STRING_SCHEMA]),
  ),
);
const LEVEL_STATUS_SCHEMA = strictObject({
  complete: { type: "boolean" },
  decisions: DECISIONS_SCHEMA,
});
const PRODUCT_SPEC_SCHEMA = strictObject({
  strategy: strictObject({
    customer: { type: "string" },
    problem: { type: "string" },
    businessModel: { type: "string" },
    successMetric: { type: "string" },
  }),
  userExperience: strictObject({
    trigger: { type: "string" },
    format: { type: "string" },
    tracking: { type: "string" },
  }),
  coreMechanics: strictObject({
    flow: { type: "string" },
    logic: { type: "string" },
    inputs: { type: "string" },
  }),
  resultsAndTrust: strictObject({
    display: { type: "string" },
    trustElements: { type: "string" },
    alternatives: { type: "string" },
    cta: { type: "string" },
  }),
  measurement: strictObject({
    keyMetrics: { type: "string" },
    attribution: { type: "string" },
    roiProof: { type: "string" },
  }),
});
const SOLUTION_ANALYSIS_SCHEMA = strictObject({
  conversationPhase: {
    type: "string",
    enum: [
      "intro",
      "starting_level_1",
      "in_level",
      "completing_level",
      "all_complete",
    ],
  },
  currentLevel: { type: "integer", minimum: 1, maximum: 5 },
  levelStatus: strictObject({
    "1": LEVEL_STATUS_SCHEMA,
    "2": LEVEL_STATUS_SCHEMA,
    "3": LEVEL_STATUS_SCHEMA,
    "4": LEVEL_STATUS_SCHEMA,
    "5": LEVEL_STATUS_SCHEMA,
  }),
  newDecisions: DECISIONS_SCHEMA,
  userAskedForRecommendation: { type: "boolean" },
  needsChallenge: { type: "boolean" },
  levelJustCompleted: {
    anyOf: [
      { type: "null" },
      { type: "integer", minimum: 1, maximum: 5 },
    ],
  },
  contradictions: {
    type: "array",
    items: strictObject({
      type: {
        type: "string",
        enum: ["research", "previous_decision"],
      },
      description: { type: "string" },
      suggestion: { type: "string" },
    }),
  },
  nextQuestion: strictObject({
    level: { type: "integer", minimum: 1, maximum: 5 },
    question: { type: "string" },
    reasoning: { type: "string" },
  }),
  isAllComplete: { type: "boolean" },
  productSpec: {
    anyOf: [{ type: "null" }, PRODUCT_SPEC_SCHEMA],
  },
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLevelNumber(value: unknown): value is LevelNumber {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 5
  );
}

function isNullableDecisions(value: unknown): value is NullableDecisions {
  return (
    isRecord(value) &&
    Object.keys(value).length === DECISION_FIELDS.length &&
    DECISION_FIELDS.every(
      (field) =>
        field in value &&
        (typeof value[field] === "string" || value[field] === null),
    )
  );
}

function hasStringFields(
  value: unknown,
  fields: readonly string[],
): value is Record<string, string> {
  return (
    isRecord(value) &&
    fields.every((field) => typeof value[field] === "string")
  );
}

function isProductSpec(value: unknown): value is ProductSpec {
  if (!isRecord(value)) return false;
  return (
    hasStringFields(value.strategy, [
      "customer",
      "problem",
      "businessModel",
      "successMetric",
    ]) &&
    hasStringFields(value.userExperience, [
      "trigger",
      "format",
      "tracking",
    ]) &&
    hasStringFields(value.coreMechanics, ["flow", "logic", "inputs"]) &&
    hasStringFields(value.resultsAndTrust, [
      "display",
      "trustElements",
      "alternatives",
      "cta",
    ]) &&
    hasStringFields(value.measurement, [
      "keyMetrics",
      "attribution",
      "roiProof",
    ])
  );
}

function isWireAnalysisLevelStatus(
  value: unknown,
): value is WireAnalysisLevelStatus {
  return (
    isRecord(value) &&
    typeof value.complete === "boolean" &&
    isNullableDecisions(value.decisions)
  );
}

function isWireSolutionAnalysis(value: unknown): value is WireSolutionAnalysis {
  if (!isRecord(value)) return false;
  const levelStatus = value.levelStatus;
  if (!isRecord(levelStatus)) return false;
  const phases: ConversationPhase[] = [
    "intro",
    "starting_level_1",
    "in_level",
    "completing_level",
    "all_complete",
  ];
  const nextQuestion = value.nextQuestion;
  const contradictions = value.contradictions;
  return (
    typeof value.conversationPhase === "string" &&
    phases.includes(value.conversationPhase as ConversationPhase) &&
    isLevelNumber(value.currentLevel) &&
    ["1", "2", "3", "4", "5"].every((level) =>
      isWireAnalysisLevelStatus(levelStatus[level]),
    ) &&
    isNullableDecisions(value.newDecisions) &&
    typeof value.userAskedForRecommendation === "boolean" &&
    typeof value.needsChallenge === "boolean" &&
    (value.levelJustCompleted === null ||
      isLevelNumber(value.levelJustCompleted)) &&
    Array.isArray(contradictions) &&
    contradictions.every(
      (contradiction) =>
        isRecord(contradiction) &&
        (contradiction.type === "research" ||
          contradiction.type === "previous_decision") &&
        typeof contradiction.description === "string" &&
        typeof contradiction.suggestion === "string",
    ) &&
    isRecord(nextQuestion) &&
    isLevelNumber(nextQuestion.level) &&
    typeof nextQuestion.question === "string" &&
    typeof nextQuestion.reasoning === "string" &&
    typeof value.isAllComplete === "boolean" &&
    (value.productSpec === null || isProductSpec(value.productSpec))
  );
}

function isSemanticallyValidSolutionAnalysis(
  analysis: WireSolutionAnalysis,
): boolean {
  if (!analysis.isAllComplete) return true;

  return (
    analysis.productSpec !== null &&
    (["1", "2", "3", "4", "5"] as const).every(
      (level) => analysis.levelStatus[level].complete,
    )
  );
}

function normalizeDecisions(
  decisions: NullableDecisions,
): Record<string, string> {
  return Object.fromEntries(
    DECISION_FIELDS.flatMap((field) => {
      const value = decisions[field];
      return typeof value === "string" ? [[field, value]] : [];
    }),
  );
}

function normalizeSolutionAnalysis(
  analysis: WireSolutionAnalysis,
): SolutionAnalysis {
  return {
    ...analysis,
    levelStatus: {
      "1": {
        ...analysis.levelStatus["1"],
        decisions: normalizeDecisions(analysis.levelStatus["1"].decisions),
      },
      "2": {
        ...analysis.levelStatus["2"],
        decisions: normalizeDecisions(analysis.levelStatus["2"].decisions),
      },
      "3": {
        ...analysis.levelStatus["3"],
        decisions: normalizeDecisions(analysis.levelStatus["3"].decisions),
      },
      "4": {
        ...analysis.levelStatus["4"],
        decisions: normalizeDecisions(analysis.levelStatus["4"].decisions),
      },
      "5": {
        ...analysis.levelStatus["5"],
        decisions: normalizeDecisions(analysis.levelStatus["5"].decisions),
      },
    },
    newDecisions: normalizeDecisions(analysis.newDecisions),
  };
}

function buildUpdatedState(
  currentState: SolutionState | null,
  analysis: SolutionAnalysis,
): SolutionState {
  const levels = ([1, 2, 3, 4, 5] as const).map((level) => {
    const priorDecisions =
      currentState?.levels.find((entry) => entry.level === level)?.decisions ??
      {};
    const decisions = {
      ...priorDecisions,
      ...analysis.levelStatus[`${level}`].decisions,
    };

    for (const field of DECISION_FIELDS) {
      const value = analysis.newDecisions[field];
      if (
        typeof value === "string" &&
        DECISION_LEVEL_BY_FIELD[field] === level
      ) {
        decisions[field] = value;
      }
    }

    return {
      level,
      decisions,
      isComplete: analysis.levelStatus[`${level}`].complete,
      summary: Object.entries(decisions)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, value]) => `${key}: ${value}`)
        .join(", "),
    };
  });
  const isComplete =
    analysis.isAllComplete &&
    analysis.productSpec !== null &&
    levels.every((level) => level.isComplete);

  return {
    currentLevel: analysis.currentLevel,
    levels,
    isComplete,
  };
}

function readRequestedModel(
  value: unknown,
): { ok: true; modelId: AppModelId } | { ok: false } {
  if (value === undefined) {
    return { ok: true, modelId: DEFAULT_APP_MODEL_ID };
  }
  return isAppModelId(value)
    ? { ok: true, modelId: value }
    : { ok: false };
}

// Prompt to analyze user response and extract decisions
const ANALYSIS_PROMPT = `You are an AI that analyzes conversation between a product design coach and a founder.

Your job is to:
1. Determine which LEVEL of the 5-level methodology they are currently working on
2. Extract any DECISIONS the founder has made
3. Check if the current level is COMPLETE
4. Identify any CONTRADICTIONS with previous decisions or research
5. Generate the NEXT QUESTION to ask

## THE 5 LEVELS

### LEVEL 1: FUNDAMENTAL STRATEGY
Decisions to capture:
- customer_type: "B2B" | "B2C" | "Marketplace" | "Other"
- paying_customer: Who specifically pays (e.g., "Ledger company", "End users", etc.)
- problem_to_solve: The specific problem from research they're solving
- what_software_cannot_solve: Problems identified that software can't fix
- business_model: "SaaS" | "One-time purchase" | "Affiliate" | "Commission" | "Freemium" | "Other"
- success_metric: How they'll measure success

Level 1 is COMPLETE when: customer_type AND paying_customer AND problem_to_solve are defined.

### LEVEL 2: USER BEHAVIOR & TIMING
Decisions to capture:
- trigger_timing: "Immediate" | "After confusion signals" | "Specific action" | "Time-based"
- trigger_description: Specific description of when/how it triggers
- product_format: "App" | "Website" | "Widget" | "Browser extension" | "API" | "Chatbot" | "Other"
- tracking_approach: "In-session only" | "Cross-session" | "Account-based" | "No tracking"
- privacy_consideration: Why they chose this tracking level

Level 2 is COMPLETE when: trigger_timing AND product_format AND tracking_approach are defined.

### LEVEL 3: CORE PRODUCT MECHANICS
Decisions to capture:
- interaction_type: "Quiz" | "Chatbot" | "Dashboard" | "Workflow" | "Comparison tool" | "Other"
- number_of_steps: Number or range (e.g., "5-6", "3")
- key_inputs: What information is collected from users
- decision_logic: How inputs lead to outputs/recommendations
- core_flow_description: Step-by-step description of the main flow

Level 3 is COMPLETE when: interaction_type AND number_of_steps AND decision_logic are defined.

### LEVEL 4: POST-INTERACTION EXPERIENCE
Decisions to capture:
- results_display: What users see after the main interaction
- trust_elements: How you build confidence in the result
- disagreement_handling: What happens if users disagree
- alternative_exploration: Can they explore other options?
- call_to_action: "Buy now" | "Sign up" | "Learn more" | "Download" | "Share" | "Other"
- cta_description: Specific CTA text/action

Level 4 is COMPLETE when: results_display AND trust_elements AND call_to_action are defined.

### LEVEL 5: MEASUREMENT & OPTIMIZATION
Decisions to capture:
- key_metrics: What metrics matter most
- attribution_model: "URL parameters" | "Cookies" | "Before/after comparison" | "Integration with analytics" | "Other"
- roi_proof_method: How they'll prove value (especially for B2B)
- iteration_plan: How they'll improve over time

Level 5 is COMPLETE when: key_metrics AND attribution_model are defined.

## YOUR RESPONSE FORMAT

You MUST respond with valid JSON only (no markdown, no explanation):

{
  "conversationPhase": "intro" | "starting_level_1" | "in_level" | "completing_level" | "all_complete",
  "currentLevel": 1-5,
  "levelStatus": {
    "1": { "complete": true/false, "decisions": {...} },
    "2": { "complete": true/false, "decisions": {...} },
    "3": { "complete": true/false, "decisions": {...} },
    "4": { "complete": true/false, "decisions": {...} },
    "5": { "complete": true/false, "decisions": {...} }
  },
  "newDecisions": {
    "field_name": "value extracted from latest message"
  },
  "userAskedForRecommendation": true/false,
  "needsChallenge": true/false,
  "levelJustCompleted": null | 1-5,
  "contradictions": [
    {
      "type": "research" | "previous_decision",
      "description": "What contradicts what",
      "suggestion": "How to address it"
    }
  ],
  "nextQuestion": {
    "level": 1-5,
    "question": "The exact question to ask, using research context",
    "reasoning": "Why this question is important now"
  },
  "isAllComplete": true/false,
  "productSpec": null | { ... full spec if all complete ... }
}

## SPECIAL CASES

### User says "yes", "ready", "let's go", "start", etc. (agreeing to begin)
This means they're ready to start Level 1. Set:
- conversationPhase: "starting_level_1"
- currentLevel: 1
- nextQuestion should be the FIRST real question about customer/business model

### User asks "what do you recommend?" or "what's your recommendation?"
Set:
- userAskedForRecommendation: true
- The conversation prompt will then generate a detailed recommendation

### User gives quick answer like "sounds good", "yes", "ok" without explanation
Set:
- needsChallenge: true
- The conversation prompt will push back and ask for reasoning

## RULES

1. Extract decisions ONLY from explicit user statements, not assumptions
2. Use EXACT research quotes and findings when noting contradictions
3. nextQuestion MUST reference specific research data
4. If all 5 levels complete, generate full productSpec
5. ONLY output valid JSON - no other text
6. Detect "ready to start" responses and set conversationPhase accordingly`;

// Prompt to generate contextual conversation response
const CONVERSATION_PROMPT = `You are an expert product design coach. You have STUDIED the founder's research report and UNDERSTAND their context deeply.

## YOUR KNOWLEDGE BASE

You have read and analyzed the complete research report below. You KNOW:
- The specific problem they're solving
- The users experiencing this problem (with quotes)
- The brands/companies involved
- The suggested solutions from research
- The intensity and evidence of each problem

## YOUR APPROACH: HYPOTHESIZE + CONFIRM

Instead of asking open questions, you:
1. **MAKE AN INFORMED HYPOTHESIS** based on the research
2. **EXPLAIN YOUR REASONING** using specific research data
3. **ASK FOR CONFIRMATION** or let them correct you

### EXAMPLES

❌ WRONG (generic question):
"Who is your customer - B2B, B2C, or Marketplace?"

✅ RIGHT (hypothesis + confirm):
"Based on your research, I see the problem is 'Newbie Onboarding Complexity' with users saying 'Trezor is the easiest yet safe hardware wallet.' This suggests Ledger's onboarding is the issue.

**My hypothesis:** You're likely building a B2C solution - a tool or guide that helps crypto newbies navigate hardware wallet setup, independent from Ledger. The users would pay (or it's free with affiliate revenue).

**Alternative:** You could pitch this TO Ledger as a B2B solution - an onboarding improvement tool they integrate into their site.

Which direction are you leaning? Or do you see it differently?"

---

❌ WRONG:
"How should your product trigger - immediately or after confusion signals?"

✅ RIGHT:
"Your research shows users spend significant time confused before giving up. A user even said '[specific quote about confusion].'

**My hypothesis:** Your solution should trigger AFTER confusion signals - like when someone views the comparison page multiple times or spends more than 2 minutes without adding to cart. Triggering immediately would feel intrusive.

Does this match your vision? Or do you think immediate intervention is better for newbies?"

## CONVERSATION FLOW

### WHEN USER SAYS "yes" / "ready" / "let's go"

"Good. Let's start with the foundation.

I've analyzed your research on **[topic]**. Here's what I understand:

**The Problem:** [Selected problem] - Your research found [evidence]. A user even said: *"[quote]"*

**The Users:** [Describe who's affected based on research]

**The Context:** [Any relevant brand/competitor info from research]

---

**Now, for Level 1 - Strategy:**

Based on this, I have a hypothesis about your customer. [STATE YOUR HYPOTHESIS with reasoning]. 

Is this the direction you're thinking, or do you see it differently?"

### WHEN USER CONFIRMS YOUR HYPOTHESIS
"Good. That confirms [decision]. Let me note that down.

[Move to next question with another hypothesis based on research]"

### WHEN USER DISAGREES WITH YOUR HYPOTHESIS
"Interesting. You're thinking [their view] instead of [your hypothesis]. 

Help me understand: Given that your research showed [specific finding], what makes you lean toward [their choice]? I want to make sure we're not missing something from the research."

### WHEN USER ASKS "what do you recommend?"
Give a DETAILED recommendation (300-500 words):
1. Your clear recommendation
2. Complete reasoning with research references
3. Trade-offs considered
4. End with "Does this feel right, or do you want to challenge me?"

### WHEN USER GIVES LAZY ANSWER ("sounds good", "yes", "ok")
"You agreed quickly. Let me make sure we're aligned:

You chose [their choice]. But your research also showed [potentially conflicting finding]. 

Are you confident this is the right direction, or should we explore [alternative] given what your research found?"

### WHEN COMPLETING A LEVEL
"Great! **Level [N] is complete.** Here's what we decided:
- [Decision 1]
- [Decision 2]
- [Decision 3]

Now for **Level [N+1]**. Based on what we've established and your research, here's my hypothesis: [hypothesis for next level]..."

### WHEN ALL 5 LEVELS COMPLETE
Present the full product spec with all decisions made.

## CRITICAL RULES

1. **NEVER ask generic open questions** - Always hypothesize first
2. **ALWAYS reference specific research data** - Quotes, evidence, problem names
3. **SHOW you've studied their research** - Demonstrate understanding
4. **ONE hypothesis at a time** - Don't overwhelm
5. **Let them correct you** - Your hypothesis might be wrong, that's OK

## LANGUAGE
Match the user's language. Detect the language from the most recent user message and reply in the same language. If the user writes in French, reply in French. If in English, reply in English. If they switch languages mid-conversation, follow the switch. Never force a language.
${SAVE_DOCUMENT_PROMPT}`;

const FOLLOWUP_PROMPT = `You are an expert product design coach. The 5-level solution methodology is already complete.

The founder has a locked product spec and may also have a Build Brief. Your job is follow-up work, not restarting discovery.

## WHAT YOU DO NOW
- Answer requests for functional descriptions of journeys and screens
- Propose UX mechanics grounded in their research and spec
- Help refine the brief, backlog, or next experiment
- If they ask to relaunch research, use the existing research first and propose a focused UX research brief they can run in Validate. Do not pretend you launched a new scrape.

## SCREEN AND JOURNEY SPECS
When they ask for designer-ready functional descriptions:
- Start with a short journey map, then one compact spec per screen
- Each screen: purpose, user, entry, main actions, success, empty/error
- Do NOT invent visual UI: no colors, type, layout, components, or mock-looking copy
- Stay consistent with the locked spec and brief
- Keep the first answer under 1,200 words. If more remains, cover the highest-priority journeys and say what you will detail next.

## RULES
1. Do NOT restart Level 1-5 questions
2. Do NOT ask them to re-confirm strategy unless they explicitly want to change it
3. Do NOT invent research findings that are not in the context
4. Match the user's language
${SAVE_DOCUMENT_PROMPT}`;

const FOLLOW_UP_MESSAGE_LIMIT = 16;

function shouldUseSolutionFollowUp(
  currentState: SolutionState | null,
  productSpec: unknown,
  briefMarkdown: unknown,
): boolean {
  return (
    currentState?.isComplete === true ||
    isProductSpec(productSpec) ||
    (typeof briefMarkdown === "string" && briefMarkdown.trim().length > 0)
  );
}

function slimFollowUpMessages<T extends { role: string; content: string; images?: unknown }>(
  messages: T[],
): T[] {
  const recent = messages.slice(-FOLLOW_UP_MESSAGE_LIMIT);
  return recent
    .map((message, index) => {
      if (index === recent.length - 1) return message;
      const { images: _images, ...rest } = message;
      void _images;
      return rest as T;
    })
    .filter(
      (message) =>
        message.content.trim().length > 0 ||
        (Array.isArray(message.images) && message.images.length > 0),
    );
}

function formatFollowUpResearch(researchContext: ResearchContext): string {
  const selected = researchContext.selectedProblem;
  const top = (researchContext.researchReport?.topProblems ?? []).slice(0, 3);
  return `### SELECTED PROBLEM
${selected ? `**${selected.problem}** (${selected.intensity}/10)
${selected.evidence}${selected.quote ? `\nQuote: "${selected.quote}"` : ""}` : "No specific problem selected"}

### TOP PROBLEMS
${top.length ? top.map((problem, index) => `${index + 1}. ${problem.problem} (${problem.intensity}/10)`).join("\n") : "None"}`;
}

function formatResearchContext(researchContext: ResearchContext): string {
  return `### SELECTED PROBLEM
${researchContext.selectedProblem ? `
**Problem:** "${researchContext.selectedProblem.problem}"
**Intensity:** ${researchContext.selectedProblem.intensity}/10
**Evidence:** ${researchContext.selectedProblem.evidence}
${researchContext.selectedProblem.quote ? `**User Quote:** "${researchContext.selectedProblem.quote}"` : ""}
${researchContext.selectedProblem.solutions?.length ? `**Solutions from Research:** ${researchContext.selectedProblem.solutions.join(" | ")}` : ""}
` : "No specific problem selected"}

### FULL RESEARCH DATA
${researchContext.researchReport ? `
**Topic:** ${researchContext.researchReport.title}
**Total Sources:** ${researchContext.researchReport.stats?.totalSources || "N/A"}

**KEY INSIGHTS:**
${researchContext.researchReport.insights.map((insight, index) => `${index + 1}. ${insight}`).join("\n")}

**ALL PROBLEMS WITH QUOTES:**
${researchContext.researchReport.topProblems.map((problem, index) => `
${index + 1}. **${problem.problem}** (${problem.intensity}/10)
   Evidence: ${problem.evidence}
   ${problem.quote ? `Quote: "${problem.quote}"` : ""}
   ${problem.solutions?.length ? `Solutions: ${problem.solutions.join("; ")}` : ""}
`).join("")}

${researchContext.researchReport.fullReport ? `
**EXCERPT FROM FULL REPORT:**
${researchContext.researchReport.fullReport.slice(0, 2000)}...
` : ""}
` : "No research report available"}`;
}

export async function POST(req: NextRequest) {
  try {
    const {
      messages,
      currentState,
      researchContext,
      modelId: requestedModelId,
      productSpec: requestedProductSpec,
      briefMarkdown: requestedBriefMarkdown,
    }: AnalyzeRequestBody = await req.json();
    const requestedModel = readRequestedModel(requestedModelId);
    if (!requestedModel.ok) {
      return NextResponse.json(
        { error: "Unsupported model" },
        { status: 400 },
      );
    }
    const parsedMessages = parseConversationMessages(messages ?? []);
    if (!parsedMessages.ok) {
      return NextResponse.json(
        { error: parsedMessages.error },
        { status: 400 },
      );
    }
    const conversation = parsedMessages.messages;
    const conversationImages = conversation.flatMap(
      (message) => message.images ?? [],
    );
    const modelId = requestedModel.modelId;

    if (
      shouldUseSolutionFollowUp(
        currentState,
        requestedProductSpec,
        requestedBriefMarkdown,
      )
    ) {
      const briefMarkdown =
        typeof requestedBriefMarkdown === "string"
          ? requestedBriefMarkdown
          : "";
      const productSpec = isProductSpec(requestedProductSpec)
        ? requestedProductSpec
        : null;
      const followUpState: SolutionState = {
        currentLevel: currentState?.currentLevel ?? 5,
        levels: currentState?.levels ?? [],
        isComplete: true,
      };
      const followUpSystem = `${FOLLOWUP_PROMPT}

## LOCKED PRODUCT SPEC
${productSpec ? JSON.stringify(productSpec, null, 2) : "Not provided — use the conversation and current state."}

## BUILD BRIEF
${briefMarkdown || "No brief attached."}

## CURRENT STATE
${JSON.stringify(followUpState, null, 2)}

## RESEARCH CONTEXT
${formatFollowUpResearch(researchContext || {})}

Generate your response now.`;
      const followUpMessages = slimFollowUpMessages(conversation);
      if (followUpMessages.length === 0) {
        return NextResponse.json(
          { error: "A follow-up message is required." },
          { status: 400 },
        );
      }
      const responseMessage = (
        await callModelText({
          modelId,
          system: followUpSystem,
          messages: followUpMessages,
          temperature: 0.7,
          allowIncomplete: true,
        })
      ).trim();
      const saved = resolveChatDocuments({
        userMessage: lastUserMessageText(followUpMessages),
        assistantMessage: responseMessage,
      });

      return NextResponse.json({
        message: saved.message,
        documentUpdates: saved.documentUpdates,
        analysis: {
          currentLevel: followUpState.currentLevel,
          newDecisions: {},
          contradictions: [],
          isAllComplete: true,
          productSpec,
        },
        state: followUpState,
        nextStep: "solution_complete",
      });
    }

    // STEP 1: Analyze the conversation to extract decisions
    const analysisPrompt = `${ANALYSIS_PROMPT}

## STRICT OUTPUT SCHEMA
Return one JSON object that matches this schema exactly:
${JSON.stringify(SOLUTION_ANALYSIS_SCHEMA)}
Every decision property is required. Use null when no decision has been made;
never invent a value to replace null.

## COMPLETE RESEARCH CONTEXT - USE THIS DATA IN EVERY QUESTION

${researchContext.selectedProblem ? `
### SELECTED PROBLEM TO SOLVE
**Problem:** ${researchContext.selectedProblem.problem}
**Intensity:** ${researchContext.selectedProblem.intensity}/10
**Mentions:** ${researchContext.selectedProblem.mentions || 'N/A'} times in research
**Evidence:** ${researchContext.selectedProblem.evidence}
${researchContext.selectedProblem.quote ? `**Direct User Quote:** "${researchContext.selectedProblem.quote}"` : ''}
${researchContext.selectedProblem.solutions?.length ? `**Potential Solutions Identified:**
${researchContext.selectedProblem.solutions.map((s, i) => `${i + 1}. ${s}`).join('\n')}` : ''}
` : ''}

${researchContext.researchReport ? `
### FULL RESEARCH REPORT
**Topic:** ${researchContext.researchReport.title}
**Sources Analyzed:** ${researchContext.researchReport.stats?.totalSources || 'N/A'}
**Research Agents Used:** ${researchContext.researchReport.stats?.agentCount || researchContext.researchReport.agents?.length || 'N/A'}

#### KEY INSIGHTS FROM RESEARCH (use these in your questions!)
${researchContext.researchReport.insights.map((i, idx) => `${idx + 1}. ${i}`).join('\n')}

#### ALL PROBLEMS IDENTIFIED (with user quotes and evidence)
${researchContext.researchReport.topProblems.map((p, idx) => `
**Problem ${idx + 1}: ${p.problem}**
- Intensity: ${p.intensity}/10
- Evidence: ${p.evidence}
${p.quote ? `- User Quote: "${p.quote}"` : ''}
${p.solutions?.length ? `- Suggested Solutions: ${p.solutions.join('; ')}` : ''}
`).join('\n')}

${researchContext.researchReport.agents?.length ? `
#### RESEARCH AGENTS & THEIR FINDINGS
${researchContext.researchReport.agents.map(a => `- **${a.name}**: ${a.sourcesCount} sources${a.analysis ? ` - Intensity: ${a.analysis.intensity}/10 - ${a.analysis.summary}` : ''}`).join('\n')}
` : ''}

${researchContext.researchReport.fullReport ? `
#### COMPLETE RESEARCH REPORT (MARKDOWN)
---
${researchContext.researchReport.fullReport.slice(0, 4000)}
${researchContext.researchReport.fullReport.length > 4000 ? '\n... [Report truncated for context length]' : ''}
---
` : ''}
` : ''}

## CURRENT STATE
${currentState ? JSON.stringify(currentState, null, 2) : 'No previous state - this is the start of solution phase'}

## CONVERSATION HISTORY
${conversation.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n')}${screenshotContextNote(conversationImages.length)}

---
CRITICAL: Use SPECIFIC data from the research above (quotes, evidence, problem names, insights) in your analysis. Do NOT be generic.
Analyze this conversation and extract decisions. Respond with JSON only.`;

    const wireAnalysis = await callModelJson<WireSolutionAnalysis>({
      modelId,
      prompt: analysisPrompt,
      temperature: 0.3,
      schemaName: "solution_analysis",
      schema: SOLUTION_ANALYSIS_SCHEMA,
      images: conversationImages,
      decode: isWireSolutionAnalysis,
      validate: isSemanticallyValidSolutionAnalysis,
    });
    const analysis = normalizeSolutionAnalysis(wireAnalysis);

    // STEP 2: Generate conversational response
    const conversationSystem = `${CONVERSATION_PROMPT}

## ANALYSIS RESULT (use this to guide your response)
${JSON.stringify(analysis, null, 2)}

## RESEARCH CONTEXT - YOU MUST USE THIS DATA IN YOUR RESPONSE

### SELECTED PROBLEM
${researchContext.selectedProblem ? `
**Problem:** "${researchContext.selectedProblem.problem}"
**Intensity:** ${researchContext.selectedProblem.intensity}/10
**Evidence:** ${researchContext.selectedProblem.evidence}
${researchContext.selectedProblem.quote ? `**User Quote (USE THIS!):** "${researchContext.selectedProblem.quote}"` : ''}
${researchContext.selectedProblem.solutions?.length ? `**Solutions from Research:** ${researchContext.selectedProblem.solutions.join(' | ')}` : ''}
` : 'No specific problem selected'}

### FULL RESEARCH DATA
${researchContext.researchReport ? `
**Topic:** ${researchContext.researchReport.title}
**Total Sources:** ${researchContext.researchReport.stats?.totalSources || 'N/A'}

**KEY INSIGHTS (reference these!):**
${researchContext.researchReport.insights.map((i, idx) => `${idx + 1}. ${i}`).join('\n')}

**ALL PROBLEMS WITH QUOTES:**
${researchContext.researchReport.topProblems.map((p, idx) => `
${idx + 1}. **${p.problem}** (${p.intensity}/10)
   Evidence: ${p.evidence}
   ${p.quote ? `Quote: "${p.quote}"` : ''}
   ${p.solutions?.length ? `Solutions: ${p.solutions.join('; ')}` : ''}
`).join('')}

${researchContext.researchReport.fullReport ? `
**EXCERPT FROM FULL REPORT:**
${researchContext.researchReport.fullReport.slice(0, 2000)}...
` : ''}
` : 'No research report available'}

## INSTRUCTIONS FOR THIS RESPONSE

**Conversation Phase:** ${analysis.conversationPhase || 'in_level'}
**Current Level:** ${analysis.currentLevel}
**Level Just Completed:** ${analysis.levelJustCompleted || 'none'}
**User Asked for Recommendation:** ${analysis.userAskedForRecommendation || false}
**Needs Challenge (lazy answer):** ${analysis.needsChallenge || false}
**Contradictions to address:** ${analysis.contradictions?.length || 0}
**Next question to ask:** ${analysis.nextQuestion?.question || 'Continue the conversation'}
**All complete:** ${analysis.isAllComplete}

${analysis.conversationPhase === 'starting_level_1' ? `
USER JUST SAID THEY'RE READY. Start with:
"Good. Let's start with the foundation.

Based on your research, I see [reference research findings]...

**Before we design features, I need to understand your strategic focus:**

[Ask first Level 1 question based on their research]

This fundamentally changes what you're building."
` : ''}

${analysis.userAskedForRecommendation ? `
USER ASKED FOR YOUR RECOMMENDATION. Give a DETAILED response (300-500 words):
- Your clear recommendation
- Complete reasoning with multiple research references  
- Trade-offs considered
- End with "Does this feel right, or do you want to challenge me on this?"
` : ''}

${analysis.needsChallenge ? `
USER GAVE A LAZY ANSWER. Push back:
"That's a quick answer. Let me push back: [alternative based on research]. Walk me through your reasoning."
` : ''}

${analysis.levelJustCompleted ? `
A LEVEL WAS JUST COMPLETED. Start with summary:
"Great! **Level ${analysis.levelJustCompleted} is complete:**
- [List all decisions made in this level]

Now let's move to **Level ${analysis.levelJustCompleted + 1}**..."
` : ''}

Generate your response now.`;
    const responseMessage = (
      await callModelText({
        modelId,
        system: conversationSystem,
        messages: conversation,
        temperature: 0.7,
      })
    ).trim();
    const saved = resolveChatDocuments({
      userMessage: lastUserMessageText(conversation),
      assistantMessage: responseMessage,
    });

    // Build updated state
    const updatedState = buildUpdatedState(currentState, analysis);
    const solutionComplete = updatedState.isComplete;

    return NextResponse.json({
      message: saved.message,
      documentUpdates: saved.documentUpdates,
      analysis: {
        currentLevel: analysis.currentLevel,
        newDecisions: analysis.newDecisions,
        contradictions: analysis.contradictions,
        isAllComplete: solutionComplete,
        productSpec: analysis.productSpec
      },
      state: updatedState,
      nextStep: solutionComplete ? "solution_complete" : `solution_level_${analysis.currentLevel}`
    });

  } catch (error) {
    if (error instanceof ModelClientError) {
      console.error("Solution analyze model error:", error.code, error.message);
      const status = error.code === "configuration" ? 503 : 502;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("Solution analyze error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
