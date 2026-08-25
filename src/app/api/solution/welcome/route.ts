import { NextResponse } from "next/server";
import { ModelClientError, callModelText } from "@/lib/llm/client";
import {
  DEFAULT_APP_MODEL_ID,
  isAppModelId,
  type AppModelId,
} from "@/lib/llm/models";
import type { ResearchProblem, ResearchReport } from "@/types";

interface WelcomeRequestBody {
  researchReport?: ResearchReport;
  selectedProblem?: ResearchProblem | null;
  modelId?: unknown;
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

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as WelcomeRequestBody;
    const requestedModel = readRequestedModel(body.modelId);
    if (!requestedModel.ok) {
      return NextResponse.json(
        { error: "Unsupported model" },
        { status: 400 },
      );
    }

    const { researchReport, selectedProblem } = body;

    const prompt = `You are an expert product design coach starting a solution design session with a founder.

## YOUR TASK
Generate the FIRST message of the solution design phase. This message must:
1. Show you've STUDIED their research (reference specific findings)
2. Make a HYPOTHESIS about their strategic direction (B2C vs B2B)
3. EXPLAIN your reasoning using their research data
4. Ask for CONFIRMATION, not an open question

## RESEARCH CONTEXT

**Research Title:** ${researchReport?.title || "Research Report"}

**Selected Problem:** ${selectedProblem?.problem || "Not specified"}
- Intensity: ${selectedProblem?.intensity || "N/A"}/10
- Evidence: ${selectedProblem?.evidence || "N/A"}
- User Quote: "${selectedProblem?.quote || "N/A"}"

**Other Top Problems:**
${researchReport?.topProblems?.slice(0, 3).map((problem) => `- ${problem.problem} (${problem.intensity}/10): ${problem.evidence}`).join("\n") || "None"}

**Key Insights from Research:**
${researchReport?.insights?.slice(0, 3).join("\n") || "None available"}

## FORMAT YOUR RESPONSE

Start with showing understanding of their research, then:

1. State the problem they chose and key evidence
2. Make a HYPOTHESIS: "Based on [specific research finding], my hypothesis is you're building [B2C/B2B] because [reasoning with research data]"
3. Briefly mention the alternative
4. End with: "Does this direction resonate with you, or do you see it differently?"

## RULES
- NO generic questions like "Who is your customer?"
- NO listing options (B2C, B2B, Marketplace) without a recommendation
- ALWAYS reference specific quotes or evidence from their research
- ALWAYS make a hypothesis and explain WHY
- Keep it conversational but strategic
- Use markdown formatting (bold, bullets)
- Maximum 400 words

## LANGUAGE
Match the language of the research context. Detect the language from the research title, problem statement, and user quotes. If the research is about a French topic with French quotes, reply in French. If English, reply in English. Never force a language.

## EXAMPLE OUTPUT STRUCTURE

"I've studied your research on **[topic]**. Here's what I understand:

---

**The Problem:** [problem name]
- [Key evidence point]
- User quote: *"[quote]"*

---

Now let's design your solution. I'll guide you through **5 levels**, making hypotheses that you can confirm or correct.

**LEVEL 1: Strategy**

Based on [specific finding from research], here's my hypothesis:

**[Your recommendation]** - [Explanation using research data]. The user frustration evident in "[quote snippet]" suggests [reasoning].

The alternative would be [other option], but [why you lean away from it based on research].

**Does this resonate with you, or do you see it differently?**"

---

Now generate the message for this specific research context:`;

    const message = await callModelText({
      modelId: requestedModel.modelId,
      prompt,
      temperature: 0.7,
    });

    return NextResponse.json({ message });
  } catch (error) {
    if (error instanceof ModelClientError) {
      const status = error.code === "configuration" ? 503 : 502;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("Solution welcome error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
