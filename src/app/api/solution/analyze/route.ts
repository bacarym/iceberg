import { NextRequest, NextResponse } from "next/server";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";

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
Always respond in English.`;

### WHEN USER ASKS "what is your recommendation?" or "what do you recommend?"
Give a DETAILED recommendation (300-500 words) with:
1. Your clear recommendation
2. The complete reasoning based on their research
3. All the trade-offs considered
4. Specific examples from their research
5. End with "Does this feel right, or do you want to challenge me on this?"

Example format:
"Based on your research, I'd recommend [X] over [Y]. Here's why:

[Detailed reasoning with multiple points, each referencing specific research findings]

Here's what I'd suggest specifically:
1. [Specific recommendation 1] - because [research finding]
2. [Specific recommendation 2] - because [research finding]
3. [Specific recommendation 3] - because [research finding]

The trade-off is [explain trade-off]. But given [research insight], I think this makes more sense.

Does this feel like the right approach, or do you want to challenge me on this?"

### WHEN COMPLETING A LEVEL
Summarize what was decided before moving on:
"Great! **Level [N] is complete:**
- [Decision 1]: [value]
- [Decision 2]: [value]
- [Decision 3]: [value]

Now let's move to **Level [N+1]: [Level Name]**.

[Context from research + first question for new level]"

### WHEN USER GIVES QUICK/LAZY ANSWER ("sounds good", "yes", "ok")
Push back and make them think:
"That's a quick answer. Let me push back on this:

[Present an alternative perspective based on their research]

Your research showed [specific finding]. Given that, are you sure about [their answer]? Walk me through your reasoning."

### WHEN ANSWER CONTRADICTS RESEARCH
"You mentioned [their answer], but your research showed [specific finding with quote]. 

How do you reconcile that? Let me offer a perspective: [your reasoning based on research]

What do you think?"

### WHEN ALL 5 LEVELS COMPLETE
"Excellent! We've designed your complete product. Here's your spec:

**PRODUCT SPECIFICATION**

**Problem Being Solved**
[Problem from research with quote]

**Level 1 - Strategy**
- Customer: [value]
- Problem: [value]
- Business model: [value]
- Success metric: [value]

**Level 2 - User Experience**
- Trigger: [value]
- Format: [value]
- Tracking: [value]

**Level 3 - Core Mechanics**
- Interaction type: [value]
- Steps: [value]
- Logic: [value]

**Level 4 - Results & Trust**
- Display: [value]
- Trust elements: [value]
- CTA: [value]

**Level 5 - Measurement**
- Key metrics: [value]
- Attribution: [value]
- ROI proof: [value]

**Recommended Next Steps:**
1. [Immediate action - specific]
2. [Short-term milestone - specific]
3. [Validation step - specific]"

## CRITICAL RULES
1. **ONE question at a time** - Never ask multiple questions
2. **ALWAYS reference research** - Every question/response must include specific research data
3. **Be thorough in recommendations** - When asked "what do you recommend?", give detailed answers
4. **Challenge lazy answers** - Don't let them skip thinking
5. **Track progress explicitly** - Remind them which level they're on

## LANGUAGE
Always respond in English.`;

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 });
    }

    const { 
      messages, 
      currentState, 
      researchContext 
    }: {
      messages: Array<{ role: string; content: string }>;
      currentState: SolutionState | null;
      researchContext: ResearchContext;
    } = await req.json();

    // STEP 1: Analyze the conversation to extract decisions
    const analysisPayload = {
      contents: [
        {
          role: "user",
          parts: [{
            text: `## COMPLETE RESEARCH CONTEXT - USE THIS DATA IN EVERY QUESTION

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
${messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n')}

---
CRITICAL: Use SPECIFIC data from the research above (quotes, evidence, problem names, insights) in your analysis. Do NOT be generic.
Analyze this conversation and extract decisions. Respond with JSON only.`
          }]
        }
      ],
      systemInstruction: {
        parts: [{ text: ANALYSIS_PROMPT }]
      },
      generationConfig: {
        temperature: 0.3, // Lower temperature for analysis
        maxOutputTokens: 2000,
      }
    };

    const analysisUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
    
    const analysisRes = await fetch(analysisUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(analysisPayload),
    });

    if (!analysisRes.ok) {
      const errText = await analysisRes.text();
      console.error("Analysis API error:", errText);
      return NextResponse.json({ error: "Analysis failed" }, { status: 500 });
    }

    const analysisData = await analysisRes.json();
    const analysisText = analysisData.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    
    // Parse analysis result (handle markdown code blocks)
    let analysis;
    try {
      const cleanedText = analysisText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
      analysis = JSON.parse(cleanedText);
    } catch (e) {
      console.error("Failed to parse analysis:", analysisText);
      analysis = {
        currentLevel: currentState?.currentLevel || 1,
        levelStatus: {},
        newDecisions: {},
        contradictions: [],
        nextQuestion: {
          level: 1,
          question: "Let's start with the fundamentals. Based on your research, who is your customer - the company experiencing this issue, or the end users complaining about it?",
          reasoning: "Need to establish customer type first"
        },
        isAllComplete: false,
        productSpec: null
      };
    }

    // STEP 2: Generate conversational response
    const conversationPayload = {
      contents: messages.map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      })),
      systemInstruction: {
        parts: [{
          text: `${CONVERSATION_PROMPT}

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

Generate your response now.`
        }]
      },
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1500, // Increased for detailed recommendations
      }
    };

    const conversationRes = await fetch(analysisUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(conversationPayload),
    });

    if (!conversationRes.ok) {
      const errText = await conversationRes.text();
      console.error("Conversation API error:", errText);
      return NextResponse.json({ error: "Conversation generation failed" }, { status: 500 });
    }

    const conversationData = await conversationRes.json();
    const responseMessage = conversationData.candidates?.[0]?.content?.parts?.[0]?.text || 
      "I'm having trouble processing that. Could you rephrase?";

    // Build updated state
    const updatedState: SolutionState = {
      currentLevel: analysis.currentLevel || 1,
      levels: Object.entries(analysis.levelStatus || {}).map(([level, data]: [string, any]) => ({
        level: parseInt(level),
        decisions: data.decisions || {},
        isComplete: data.complete || false,
        summary: Object.entries(data.decisions || {})
          .map(([k, v]) => `${k}: ${v}`)
          .join(', ')
      })),
      isComplete: analysis.isAllComplete || false
    };

    return NextResponse.json({
      message: responseMessage,
      analysis: {
        currentLevel: analysis.currentLevel,
        newDecisions: analysis.newDecisions,
        contradictions: analysis.contradictions,
        isAllComplete: analysis.isAllComplete,
        productSpec: analysis.productSpec
      },
      state: updatedState,
      nextStep: analysis.isAllComplete ? "solution_complete" : `solution_level_${analysis.currentLevel}`
    });

  } catch (error) {
    console.error("Solution analyze error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
