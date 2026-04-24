import { NextRequest, NextResponse } from "next/server";

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

async function callGemini(prompt: string): Promise<string> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2000,
        },
      }),
    }
  );

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

export async function POST(request: NextRequest) {
  try {
    const { researchReport, selectedProblem } = await request.json();

    if (!GEMINI_API_KEY) {
      return NextResponse.json(
        { error: "API key not configured" },
        { status: 500 }
      );
    }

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
${researchReport?.topProblems?.slice(0, 3).map((p: any) => `- ${p.problem} (${p.intensity}/10): ${p.evidence}`).join("\n") || "None"}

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

    const message = await callGemini(prompt);

    if (!message) {
      return NextResponse.json(
        { error: "Failed to generate message" },
        { status: 500 }
      );
    }

    return NextResponse.json({ message });
  } catch (error) {
    console.error("Solution welcome error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
