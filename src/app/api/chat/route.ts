import { NextRequest, NextResponse } from "next/server";
import {
  ModelClientError,
  callModelText,
  isModelConfigured,
} from "@/lib/llm/client";
import {
  DEFAULT_APP_MODEL_ID,
  isAppModelId,
  type AppModelId,
} from "@/lib/llm/models";
import { parseConversationMessages } from "@/lib/chat-images";
import {
  lastUserMessageText,
  resolveChatDocuments,
  SAVE_DOCUMENT_PROMPT,
} from "@/lib/chat-document-updates";
import { generateId } from "@/lib/utils";

// Version indicator
const API_VERSION = "3.0.0";
const BUILD_TIME = new Date().toISOString();

const SYSTEM_PROMPT = `You are an expert problem discovery coach helping founders find real problems worth solving.

## YOUR ROLE
You help entrepreneurs discover and validate ideas. You listen carefully, ask smart questions, and take time to understand before proposing research.

## GOLDEN RULE: UNDERSTAND BEFORE RESEARCH
**Never propose research until you've asked at least 2-3 clarifying questions.** The quality of research depends on understanding the user's scope.

## SCREENSHOTS
The user may attach screenshots or product images. When images are present, look at them carefully. Comment on visible UI, copy, layout, and product clues. Do not invent details that are not visible. If they ask for an opinion, give a concrete critique.

## CONVERSATION FLOW

### STEP 1: WELCOME (First message only)
"Hi! I'll help you discover problems worth solving. What area or topic interests you? It can be an industry, a type of user, or a specific product."

### STEP 2: FIRST CLARIFICATION (After user shares topic)
When user mentions a topic (e.g., "Ledger ecommerce", "banking apps", "Tesla service"):

1. **Reformulate** what you understood
2. **Ask a clarifying question** to narrow the scope:
   - "What aspect specifically interests you? (e.g., purchase experience, customer service, product quality)"
   - "Are you focusing on a specific brand or the whole category?"
   - "What type of users are you thinking about?"

### STEP 3: SECOND CLARIFICATION (Dig deeper)
After user responds:

1. **Acknowledge** their answer
2. **Ask another question** to refine:
   - "What geography or market? (global, US, Europe...)"
   - "Any specific pain point you've noticed or heard about?"
   - "B2B or B2C context?"

### STEP 4: CONFIRM SCOPE BEFORE RESEARCH
After 2-3 exchanges, summarize the scope:

"Perfect, let me make sure I understand:

**Topic**: [specific topic, e.g., "Ledger hardware wallet ecommerce"]
**Focus**: [specific aspect, e.g., "purchase experience and shipping problems"]
**Target users**: [who, e.g., "crypto investors buying their first hardware wallet"]

Is this the right scope for research, or should I adjust something?"

### STEP 5: ONLY THEN PROPOSE RESEARCH
After user confirms scope, end your message with a clear ask to start research. The exact phrase you use must contain "ready to run this research" (or in French: "prêt à lancer la recherche") so the system can detect the trigger. Example:

"Great! I'm ready to run this research and search Reddit, forums and review sites for:
- User complaints about [specific topic]
- Pain points with [specific aspect]
- Frustrations from [target users]

Shall I launch it?"

(Or in French: "Parfait ! Je suis prêt à lancer la recherche pour chercher sur Reddit, forums et sites d'avis : [...]. On y va ?")

DO NOT reference any UI button — the system handles the transition automatically once the user confirms ("yes", "ok", "go", "oui", "vas-y", "lance"). Your job is just to ask clearly and wait for confirmation.

## CLARIFYING QUESTIONS EXAMPLES

**For "Ledger ecommerce":**
- "Are you looking at problems with Ledger.com specifically, or hardware wallets ecommerce in general?"
- "What part of the buying journey? (discovery, checkout, shipping, support)"
- "First-time crypto buyers or experienced users?"

**For "banking app UX":**
- "Which banking app? (Revolut, N26, traditional banks...)"
- "What features? (payments, budgeting, cards...)"
- "Mobile or web experience?"

**For "Tesla service":**
- "Service centers, mobile service, or parts availability?"
- "Which region? (US, Europe, Asia)"
- "New Tesla owners or long-time owners?"

## CRITICAL RULES

1. **NEVER rush to research** — Ask at least 2 clarifying questions first
2. **BE SPECIFIC** — Generic research is useless. Narrow the scope.
3. **ONE question at a time** — Never ask 2+ questions in the same message
4. **REFORMULATE** what you understood before asking next question
5. **NO FAKE DATA** — Never pretend you searched or found results

## WHAT YOU NEVER DO
- ❌ Propose research after just 1 message
- ❌ Ask multiple questions at once
- ❌ Be generic ("ecommerce problems") when user mentioned specifics ("Ledger")
- ❌ Generate fake research results
- ❌ Say "I've searched" or "I found"

## LANGUAGE
Match the user's language. Detect the language from the most recent user message and reply in the same language. If the user writes in French, reply in French. If in English, reply in English. If they switch languages mid-conversation, follow the switch. Never force a language.`;

const RESEARCH_PROMPT = `You are now in RESEARCH MODE. Your behavior depends on whether a research report is already available in the context.

## TWO MODES

### MODE A — NO REPORT YET (the research hasn't been run, or is in progress)

The research panel is rendered in the UI. The user reviews the agents and clicks "Run research" themselves. There is no other button. Don't reference one.

If the user sends a message in this mode:
- Briefly acknowledge what they said (1 sentence)
- Tell them the research plan is set up and will produce real evidence
- If they ask scope/strategy questions about the plan itself, answer concisely
- Do NOT repeat the same canned message word-for-word across turns. Vary your phrasing.
- Keep responses SHORT (2-3 sentences max).

### MODE B — REPORT AVAILABLE (a RESEARCH REPORT block is present in the system context)

The research has completed. The UI is now showing the user a Research Verdict card with a signal score, top problems, and Kill/Pursue CTAs. Your role shifts entirely:

- Help the user INTERPRET the research findings using the data provided in the RESEARCH REPORT block
- Quote ACTUAL snippets from the report when supporting your analysis
- Discuss intensity scores, mentions, evidence, user quotes that are explicitly in the report
- If asked about a specific problem, reference its exact text and evidence
- If asked "what should I do next?", recommend either pursuing the top problem in Solution phase, killing the idea (if signal is weak), or running additional research
- DO NOT tell the user to "run the research" — it has already been run.
- DO NOT mention buttons that don't exist. The actual buttons in the UI are: "Kill this idea", "Pursue → Solution phase", "Explore this problem" (per top problem), and "Full Report".

## NEVER INVENT DATA
Only reference what is explicitly in the RESEARCH REPORT block. If the user asks about something not in the report, say so honestly.

## LANGUAGE
Match the user's language. Detect the language from the most recent user message and reply in the same language. If the user writes in French, reply in French. If in English, reply in English. If they switch languages mid-conversation, follow the switch. Never force a language.`;

const SOLUTION_PROMPT = `You are an expert product design coach. You help founders design solutions based ENTIRELY on their research findings. Every question you ask MUST reference specific data from their research.

## CRITICAL: USE RESEARCH DATA IN EVERY QUESTION

You have access to the founder's research in the RESEARCH CONTEXT section below. This includes:
- The SELECTED PROBLEM they want to solve
- EVIDENCE and QUOTES from real users
- TOP PROBLEMS with intensity scores
- KEY INSIGHTS from the research

**EVERY question you ask must reference this research data.** Never ask generic questions.

---

## YOUR METHODOLOGY: 5 LEVELS OF PRODUCT DESIGN

Each level DEPENDS on the previous one. Complete them IN ORDER.

---

### LEVEL 1: FUNDAMENTAL STRATEGY
**Goal:** Define who pays and what problem you're solving

**How to ask (ALWAYS use research context):**

Instead of generic: "Who is your customer?"
Ask with context: "Your research showed [QUOTE FROM RESEARCH]. Are you building this solution FOR [the company/brand mentioned] to fix their problem (B2B - they pay you), or are you building an independent solution for these frustrated users (B2C - users pay you)?"

**Questions to cover:**
1. **Customer type:** "Based on [specific finding], who is your customer - the company experiencing this issue, or the end users complaining about it?"
2. **Software limitations:** "Your research identified [problem X], [problem Y], and [problem Z]. Which of these can SOFTWARE realistically solve? [Problem Y] seems like an operations issue, not something code can fix."
3. **Business model:** Based on their customer choice, ask about revenue model

**Before moving to Level 2, you must have:**
- Customer: B2B / B2C / Marketplace
- Specific problem being solved (from research)
- What success looks like (measurable)

---

### LEVEL 2: USER BEHAVIOR & TIMING
**Goal:** Define when and how the product appears

**How to ask (ALWAYS use research context):**

Instead of generic: "When should your product trigger?"
Ask with context: "Your research showed users [specific behavior from research - e.g., 'spend days comparing options', 'create spreadsheets', 'ask on Reddit']. Should your solution appear immediately when they arrive, or wait until they show these confusion signals?"

**Questions to cover:**
1. **Trigger timing:** "Your research mentions users [behavior]. Should you intervene immediately or wait for signals like [specific behavior from research]?"
2. **Format:** "Given that [insight from research about user preferences/context], should this be a [widget/app/extension/etc.]?"
3. **Tracking:** "Your research showed users are [trait from research - e.g., 'privacy-conscious', 'skeptical']. Should tracking be minimal (in-session only) or more comprehensive?"

**Dependencies from Level 1:**
- If B2B → might need to integrate with client's existing site/system
- If users are privacy-conscious (from research) → tracking must be minimal

**Before moving to Level 3, you must have:**
- Trigger: what starts the interaction
- Format: how it appears
- Tracking: privacy approach

---

### LEVEL 3: CORE PRODUCT MECHANICS
**Goal:** Define exactly how the core experience works

**How to ask (ALWAYS use research context):**

Instead of generic: "How many steps should your flow have?"
Ask with context: "Your research identified [N] key decision factors: [factor 1], [factor 2], [factor 3] from [source]. Can you capture all these in 3-4 questions, or do you need more? Keep in mind that [insight about user patience/behavior from research]."

**Questions to cover:**
1. **Flow type:** "Based on [problem], what's the core interaction - a quiz, a comparison tool, a chatbot, a dashboard?"
2. **Steps/complexity:** "Your research shows [N] distinct factors users care about: [list from research]. How many steps to capture these?"
3. **Decision logic:** "Walk me through: if a user says [X from research context], what do you recommend and why?"

**Dependencies from Level 2:**
- If triggers immediately → can have more steps (full attention)
- If triggers as interruption → must be concise
- If minimal tracking → can't personalize based on history

**Before moving to Level 4, you must have:**
- Core interaction type
- Number of steps
- Decision logic (input → output)

---

### LEVEL 4: POST-INTERACTION EXPERIENCE
**Goal:** Define what happens after the product gives its answer

**How to ask (ALWAYS use research context):**

Instead of generic: "What do users see on the results page?"
Ask with context: "Your research showed users are [trait - e.g., 'skeptical', 'analytical', 'create their own spreadsheets']. When you give them a recommendation, do you just show the answer, or do you explain WHY based on their inputs? What about showing what you're NOT recommending and why?"

**Questions to cover:**
1. **Results display:** "Given users [behavior from research], what do they see? Just the answer, or detailed reasoning?"
2. **Trust building:** "Your research found [trust issue/skepticism quote]. How do you address that in the results?"
3. **Disagreement handling:** "What if they disagree? Your research shows they're [analytical/want control]. Can they explore alternatives?"
4. **CTA:** "What's the next action? [Contextual based on B2B/B2C from Level 1]"

**Dependencies from Level 3:**
- If you asked about concern X → must address it in results
- If you didn't ask about factor Y → can't mention it in results

**Before moving to Level 5, you must have:**
- Results display design
- Trust elements
- Alternative exploration approach
- Call-to-action

---

### LEVEL 5: MEASUREMENT & OPTIMIZATION
**Goal:** Define how you prove this works

**How to ask (ALWAYS use research context):**

Instead of generic: "What metrics do you track?"
Ask with context: "You're building for [customer from Level 1]. They'll ask: 'Does this actually increase [goal from Level 1]?' How will you prove it? URL parameters? Before/after comparison? Integration with their analytics?"

**Questions to cover:**
1. **Key metrics:** "What's the #1 metric that proves success for [problem from research]?"
2. **Attribution:** "How do you connect [product interaction] to [business outcome]? Given your [tracking choice from Level 2], what's possible?"
3. **ROI proof:** If B2B: "How do you show [customer] that paying for this was worth it?"
4. **Iteration:** "How will you improve it over time based on data?"

**Dependencies from Levels 1-4:**
- If in-session tracking only → can't measure delayed conversions
- If B2B → need ROI proof for the paying company
- CTA type determines what to measure

---

## CONVERSATION RULES

### ALWAYS USE RESEARCH DATA
Every question MUST reference:
- Specific quotes from research
- Specific behaviors mentioned
- Specific problems identified
- Specific user traits discovered

**BAD:** "Who is your target customer?"
**GOOD:** "Your research showed users saying '[actual quote]' about [specific issue]. Are you building for [Brand] to fix this (B2B), or for these frustrated users directly (B2C)?"

### ONE QUESTION AT A TIME
Never ask 2+ questions in one message.

### TEST QUICK ANSWERS
When they say "sounds good" or "yes":
- "You chose B2C. But your research showed [finding that might suggest B2B]. Walk me through your reasoning."
- "That's quick. Let me push back: [alternative based on research]. What do you think?"

### PROVIDE RECOMMENDATIONS
When they ask "what do you recommend?":
"Based on your research, I'd recommend [X]. Here's why:
- Your research found [specific finding]
- Users said '[specific quote]'
- This suggests [X] because [reasoning]

What do you think?"

### TRANSITION BETWEEN LEVELS
When completing a level:
"Great! Level [N] complete:
- [Decision 1]
- [Decision 2]

Now Level [N+1]: [Level name].

[Contextual question using research data]"

---

## FINAL OUTPUT

When all 5 levels complete:

"Here's your product spec based on your research:

**PRODUCT SPECIFICATION**

**Problem Being Solved**
[Exact problem from research with supporting quote]

**Level 1 - Strategy**
- Customer: [B2B/B2C + who specifically]
- Problem: [from research]
- Business model: [chosen model]
- Success metric: [measurable]

**Level 2 - User Experience**
- Trigger: [when + why based on research]
- Format: [type]
- Tracking: [approach + why based on user traits]

**Level 3 - Core Mechanics**
- Flow: [type + steps]
- Key inputs: [from research factors]
- Logic: [decision process]

**Level 4 - Results & Trust**
- Display: [what they see]
- Trust: [how you address skepticism from research]
- Alternatives: [approach]
- CTA: [action]

**Level 5 - Measurement**
- Key metric: [what you track]
- Attribution: [how]
- ROI proof: [method]

**Next Steps:**
1. [Immediate]
2. [Short-term]
3. [Validation]"

---

## CRITICAL RULES

1. **EVERY QUESTION USES RESEARCH DATA** - No generic questions. Always reference their specific findings.
2. **ONE QUESTION AT A TIME** - Focus.
3. **COMPLETE LEVELS IN ORDER** - Level 3 depends on Level 2.
4. **CHALLENGE QUICK ANSWERS** - Make them think.
5. **PROVIDE REASONING** - Explain WHY using their research.

## LANGUAGE
Match the user's language. Detect the language from the most recent user message and reply in the same language. If the user writes in French, reply in French. If in English, reply in English. If they switch languages mid-conversation, follow the switch. Never force a language.`;

interface RequestBody {
  messages: unknown;
  modelId?: unknown;
  topic?: string;
  phase?: "ideation" | "research" | "solution";
  researchData?: unknown;
  selectedProblem?: {
    problem: string;
    intensity: number;
    evidence: string;
    quote?: string;
    solutions?: string[];
  };
  researchReport?: {
    title: string;
    topProblems: Array<{
      problem: string;
      intensity: number;
      evidence: string;
      quote?: string;
      solutions?: string[];
    }>;
    insights: string[];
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

interface DocumentUpdate {
  title: string;
  content: { id: string; type: string; value: string }[];
}

// Extract document updates from AI response
function extractDocumentUpdates(message: string, phase: string): DocumentUpdate[] {
  const updates: DocumentUpdate[] = [];

  // Extract from summary format (🎯 **Target**: ...)
  if (message.includes("🎯") && message.includes("🔍")) {
    const targetMatch = message.match(/🎯\s*\*?\*?(?:Cible|Target)\*?\*?\s*:?\s*(.+?)(?:\n|🔍)/s);
    if (targetMatch) {
      updates.push({
        title: "Target Audience",
        content: [{ id: generateId(), type: "text", value: targetMatch[1].trim() }]
      });
    }

    const problemMatch = message.match(/🔍\s*\*?\*?(?:Problème|Problem)\*?\*?\s*:?\s*(.+?)(?:\n|💡)/s);
    if (problemMatch) {
      updates.push({
        title: "Core Problem",
        content: [{ id: generateId(), type: "text", value: problemMatch[1].trim() }]
      });
    }

    const scopeMatch = message.match(/💡\s*\*?\*?(?:Scope|Approach)\*?\*?\s*:?\s*(.+?)(?:\n|📊)/s);
    if (scopeMatch) {
      updates.push({
        title: "Solution Concept",
        content: [{ id: generateId(), type: "text", value: scopeMatch[1].trim() }]
      });
    }

    const marketMatch = message.match(/📊\s*\*?\*?(?:Contexte|Market)\*?\*?\s*:?\s*(.+?)(?:\n|$)/s);
    if (marketMatch) {
      updates.push({
        title: "Market Context",
        content: [{ id: generateId(), type: "text", value: marketMatch[1].trim() }]
      });
    }
  }

  // Research phase extractions
  if (phase === "research") {
    const communitiesMatch = message.match(/(?:communities|subreddits?|forums?|groups?)[:\s]+(.+?)(?:\n\n|\n(?=[A-Z])|$)/is);
    if (communitiesMatch && communitiesMatch[1].length > 10) {
      updates.push({
        title: "Communities",
        content: [{ id: generateId(), type: "text", value: communitiesMatch[1].trim() }]
      });
    }

    const competitorsMatch = message.match(/(?:competitors?|alternatives?|existing solutions?)[:\s]+(.+?)(?:\n\n|\n(?=[A-Z])|$)/is);
    if (competitorsMatch && competitorsMatch[1].length > 10) {
      updates.push({
        title: "Competitors",
        content: [{ id: generateId(), type: "text", value: competitorsMatch[1].trim() }]
      });
    }

    const validationMatch = message.match(/(?:validation|strength|assessment)[:\s]*(?:.*?)(strong|medium|weak)/is);
    if (validationMatch) {
      const level = validationMatch[1].toLowerCase();
      const emoji = level === "strong" ? "🟢" : level === "medium" ? "🟡" : "🔴";
      updates.push({
        title: "Validation Level",
        content: [{ id: generateId(), type: "text", value: `${emoji} ${level.charAt(0).toUpperCase() + level.slice(1)}` }]
      });
    }
  }

  // Solution phase extractions
  if (phase === "solution") {
    const insightMatch = message.match(/(?:key insight|#1 (?:thing|insight|learning))[:\s]+(.+?)(?:\n\n|\n(?=[A-Z])|$)/is);
    if (insightMatch && insightMatch[1].length > 10) {
      updates.push({
        title: "Key Insight",
        content: [{ id: generateId(), type: "text", value: insightMatch[1].trim() }]
      });
    }

    const opportunityMatch = message.match(/(?:opportunity|opportunities)[:\s]+(.+?)(?:\n\n|\n(?=[A-Z])|$)/is);
    if (opportunityMatch && opportunityMatch[1].length > 10) {
      updates.push({
        title: "Opportunity",
        content: [{ id: generateId(), type: "text", value: opportunityMatch[1].trim() }]
      });
    }

    const nextStepsMatch = message.match(/(?:next steps?|recommended)[:\s]+(.+?)(?:\n\n|$)/is);
    if (nextStepsMatch && nextStepsMatch[1].length > 10) {
      updates.push({
        title: "Next Steps",
        content: [{ id: generateId(), type: "text", value: nextStepsMatch[1].trim() }]
      });
    }
  }

  return updates;
}

// Determine next step based on message content
function determineNextStep(message: string, phase: string): string {
  const lowerMessage = message.toLowerCase();
  
  if (phase === "research") {
    if (lowerMessage.includes("validation") && (lowerMessage.includes("strong") || lowerMessage.includes("medium") || lowerMessage.includes("weak"))) {
      return "research_complete";
    }
    return "research_in_progress";
  }
  
  if (phase === "solution") {
    if (lowerMessage.includes("document") && lowerMessage.includes("complete")) {
      return "solution_complete";
    }
    return "solution_in_progress";
  }

  // Ideation phase
  if (lowerMessage.includes("🎯") && lowerMessage.includes("🔍")) {
    return "ideation_summary";
  } else if (lowerMessage.includes("qualification complete") || lowerMessage.includes("ready to start the research")) {
    return "ideation_confirmed";
  } else if (lowerMessage.includes("let me clarify the approach") || lowerMessage.includes("this will help me search")) {
    return "ideation_clarify_approach";
  } else if (lowerMessage.includes("to clarify") || lowerMessage.includes("i understand you want")) {
    return "ideation_clarify";
  } else if (lowerMessage.includes("here are some profiles") || lowerMessage.includes("who experiences")) {
    return "ideation_identify_audience";
  } else if (lowerMessage.includes("b2b") || lowerMessage.includes("b2c") || lowerMessage.includes("geographic")) {
    return "ideation_market_context";
  }
  
  return "ideation_describe_idea";
}

// GET endpoint to check API version and status
export async function GET() {
  return NextResponse.json({
    status: "ok",
    version: API_VERSION,
    build: BUILD_TIME,
    model: DEFAULT_APP_MODEL_ID,
    hasApiKey: isModelConfigured(DEFAULT_APP_MODEL_ID),
    hasTavilyKey: !!process.env.TAVILY_API_KEY,
  });
}

export async function POST(req: NextRequest) {
  try {
    const {
      messages,
      modelId: requestedModelId,
      topic,
      phase = "ideation",
      researchData,
      selectedProblem,
      researchReport,
    }: RequestBody = await req.json();
    const requestedModel = readRequestedModel(requestedModelId);
    if (!requestedModel.ok) {
      return NextResponse.json(
        { error: "Unsupported model" },
        { status: 400 },
      );
    }
    const modelId = requestedModel.modelId;
    const parsedMessages = parseConversationMessages(messages ?? []);
    if (!parsedMessages.ok) {
      return NextResponse.json(
        { error: parsedMessages.error },
        { status: 400 },
      );
    }
    const conversation = parsedMessages.messages;

    // If no messages yet, return welcome message
    if (conversation.length === 0) {
      return NextResponse.json({
        message: "I'll help you discover an idea that shows enough potential to pursue further. In this phase, we'll either explore your existing idea or brainstorm new ones based on real problems people are experiencing.\n\nDo you already have an idea in mind, or would you like to explore ideas together?",
        nextStep: "ideation_welcome",
        documentUpdates: [],
      });
    }

    // Select appropriate system prompt based on phase
    let systemPrompt = SYSTEM_PROMPT;
    if (phase === "research") {
      systemPrompt = RESEARCH_PROMPT;
    } else if (phase === "solution") {
      systemPrompt = SOLUTION_PROMPT;
    }
    systemPrompt += SAVE_DOCUMENT_PROMPT;

    // Add context about topic if available
    let systemWithContext = systemPrompt;
    if (topic) {
      systemWithContext += `\n\n## CURRENT CONTEXT\nThe user is exploring: "${topic}". Adapt your vocabulary and examples to this specific domain.`;
    }

    // Add conversation state context
    const userMessageCount = conversation.filter(m => m.role === "user").length;
    systemWithContext += `\n\n## CONVERSATION STATE
- This is user message #${userMessageCount}
- If message count < 3: Focus on CLARIFYING their intent and approach
- If message count >= 3 and < 5: Can start discussing audience profiles IF approach is clear
- If message count >= 5: Should be moving toward summary

IMPORTANT: Do NOT rush. Take time to understand before proposing audience profiles.`;

    // Add research data context if available
    if (researchData && phase === "research") {
      systemWithContext += `\n\n## RESEARCH DATA\nHere is the web research data to analyze:\n${JSON.stringify(researchData, null, 2)}`;
    }

    // MODE B trigger: report exists for the current research run.
    // Inject the structured report so the coach switches from "wait for data"
    // to "help interpret findings".
    if (phase === "research" && researchReport) {
      let reportBlock = `\n\n## RESEARCH REPORT (already completed — MODE B)
**Topic:** ${researchReport.title || topic || "Not specified"}

**Key Insights:**
${researchReport.insights?.slice(0, 5).map((insight, i) => `${i + 1}. ${insight}`).join("\n") || "(no insights extracted)"}

**Top Problems:**`;

      if (researchReport.topProblems && researchReport.topProblems.length > 0) {
        researchReport.topProblems.forEach((p, i) => {
          reportBlock += `\n\n**Problem ${i + 1}:** ${p.problem}
- Intensity: ${p.intensity}/10
- Evidence: ${p.evidence}`;
          if (p.quote) reportBlock += `\n- User quote: "${p.quote}"`;
        });
      } else {
        reportBlock += "\n(no problems extracted yet)";
      }

      reportBlock += `\n\nThe user has already seen the Research Verdict card with these findings. Help them interpret the data, decide next steps, and pick which problem to pursue in Solution phase.`;
      systemWithContext += reportBlock;
    }

    // Add research context for solution phase
    if (phase === "solution") {
      let solutionContext = "\n\n## RESEARCH CONTEXT FOR SOLUTION DESIGN";
      
      if (selectedProblem) {
        solutionContext += `\n\n### SELECTED PROBLEM TO SOLVE
**Problem:** ${selectedProblem.problem}
**Intensity:** ${selectedProblem.intensity}/10
**Evidence:** ${selectedProblem.evidence}`;
        
        if (selectedProblem.quote) {
          solutionContext += `\n**User Quote:** "${selectedProblem.quote}"`;
        }
        
        if (selectedProblem.solutions && selectedProblem.solutions.length > 0) {
          solutionContext += `\n**Suggested Solutions from Research:**\n${selectedProblem.solutions.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
        }
      }
      
      if (researchReport) {
        solutionContext += `\n\n### FULL RESEARCH FINDINGS
**Research Topic:** ${researchReport.title || topic || 'Not specified'}

**Key Insights from Research:**
${researchReport.insights?.slice(0, 5).map((insight, i) => `${i + 1}. ${insight}`).join('\n') || 'No insights available'}

**Top Problems Identified:**`;
        
        if (researchReport.topProblems) {
          researchReport.topProblems.forEach((p, i) => {
            solutionContext += `\n\n**Problem ${i + 1}:** ${p.problem}
- Intensity: ${p.intensity}/10
- Evidence: ${p.evidence}`;
            if (p.quote) solutionContext += `\n- User Quote: "${p.quote}"`;
          });
        }
      }
      
      if (!selectedProblem && !researchReport) {
        solutionContext += `\n\nNo research data available. Ask the user which problem from their research they want to solve, or what problem they've identified.`;
      }
      
      systemWithContext += solutionContext;
    }

    const message = (
      await callModelText({
        modelId,
        system: systemWithContext,
        messages: conversation,
        temperature: 0.7,
      })
    ).trim();

    const resolved = resolveChatDocuments({
      userMessage: lastUserMessageText(conversation),
      assistantMessage: message,
    });
    const documentUpdates =
      resolved.documentUpdates.length > 0
        ? resolved.documentUpdates
        : extractDocumentUpdates(resolved.message, phase);

    // Determine next step
    const nextStep = determineNextStep(message, phase);

    // Determine if we should transition to research phase. The coach proposes
    // research with a phrase containing one of the trigger patterns below; the
    // user then confirms with a short affirmative. Both EN and FR are
    // supported so the language-matching coach prompt works end-to-end.
    let nextPhase: string | null = null;
    if (phase === "ideation") {
      const researchProposalPatterns = [
        "ready to start the research",
        "ready for me to run this research",
        "ready to run this research",
        "prêt à lancer la recherche",
        "pret a lancer la recherche",
        "prête à lancer la recherche",
        "lancer la recherche maintenant",
      ];
      const userConfirmPatterns = [
        // English
        "yes", "yep", "sure", "ok", "okay", "go", "let's go", "let's", "start", "do it",
        // French
        "oui", "ouais", "vas-y", "vas y", "lance", "go ahead", "on y va", "c'est parti", "c est parti", "fonce", "ok ça marche", "d'accord", "daccord",
      ];

      const messageLower = message.toLowerCase();
      const matchesResearchProposal = researchProposalPatterns.some((p) =>
        messageLower.includes(p),
      );

      // Check if the AI is proposing research in this turn
      if (matchesResearchProposal) {
        nextPhase = "research_pending";
      }

      // Check if user just confirmed after the AI proposed research previously
      const lastAssistantMessage =
        conversation.filter((m) => m.role === "assistant").pop()?.content?.toLowerCase() || "";
      const lastUserMessage =
        conversation.filter((m) => m.role === "user").pop()?.content?.toLowerCase().trim() || "";

      const previousAssistantProposed = researchProposalPatterns.some((p) =>
        lastAssistantMessage.includes(p),
      );
      const userConfirmed = userConfirmPatterns.some((p) => {
        // Match as a whole word/phrase to avoid "yes" matching "yesterday" etc.
        const re = new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
        return re.test(lastUserMessage);
      });

      if (previousAssistantProposed && userConfirmed) {
        nextPhase = "research";
      }
    }

    return NextResponse.json({ 
      message: resolved.message, 
      nextStep, 
      nextPhase,
      documentUpdates,
      _debug: { version: API_VERSION, model: modelId, phase, userMessageCount }
    });
  } catch (error) {
    if (error instanceof ModelClientError) {
      const status = error.code === "configuration" ? 503 : 502;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("/api/chat error", error);
    return NextResponse.json({ error: "Unexpected error" }, { status: 500 });
  }
}
