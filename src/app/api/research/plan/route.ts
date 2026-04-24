import { NextRequest, NextResponse } from "next/server";

/**
 * Research Planning API - Generates a research plan without executing
 * Returns the intent analysis and proposed agents for user confirmation
 */

interface ResearchPlanRequest {
  topic: string;
  context?: string;
}

// Call Gemini API
async function callGemini(apiKey: string, prompt: string, maxTokens: number = 2048): Promise<string> {
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: maxTokens,
        },
      }),
    }
  );

  if (!response.ok) {
    const error = await response.text();
    console.error("Gemini API error:", error);
    throw new Error("Gemini API failed");
  }

  const data = await response.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

// Analyze research request and generate plan
async function generateResearchPlan(apiKey: string, topic: string, context: string) {
  // Extract potential entities from the topic
  const words = topic.split(/[\s,]+/);
  const potentialEntities = words.filter(w => 
    w.length > 2 && 
    (w[0] === w[0].toUpperCase() || 
     ["ledger", "trezor", "shopify", "amazon", "wallet", "crypto"].some(k => w.toLowerCase().includes(k)))
  );

  const prompt = `You are a research strategist. Analyze this research request and propose a HIGHLY TARGETED research plan.

USER'S RESEARCH REQUEST:
"${topic}"

ADDITIONAL CONTEXT:
"${context || "None provided"}"

## ⛔ ABSOLUTE RULES - VIOLATION = FAILURE:

1) **EXTRACT EXACT TERMS FROM USER REQUEST**
   - In "${topic}" I see potential key terms: ${potentialEntities.join(", ") || "none detected"}
   - Extract all brand/product/proper-noun terms the user mentioned

2) **DO NOT INTRODUCE UNREQUESTED BRANDS/DOMAINS**
   - Only use entities explicitly present in the user's request
   - If the user asked "Ledger ecommerce", focus Ledger/hardware-wallets; do NOT add Amazon/Walmart unless user wrote them
   - If the user asked "Amazon delivery problems", then Amazon is allowed

3) **EVERY agent query MUST contain at least one extracted entity**
   - ✅ "<entity> website problems complaints"
   - ✅ "<entity> shipping issues reddit"
   - ❌ "ecommerce delivery problems" (too generic, no entity)
   - ❌ "other-brand shipping issues" (entity not requested)

4) **keyEntities MUST come from the user's request**
   - Do not invent brands; do not broaden to competitors unless the user mentioned them

## EXAMPLE - CORRECT:
User request: "Ledger ecommerce or Hardware wallet ecommerce"

CORRECT response:
{
  "intent": {
    "domain": "Cryptocurrency hardware wallet ecommerce",
    "userType": "Crypto investors buying Ledger/Trezor hardware wallets",
    "problemFocus": "Problems specific to buying hardware wallets online",
    "keyEntities": ["Ledger", "hardware wallet", "Trezor", "cold wallet", "crypto wallet"],
    "researchGoal": "Find user complaints about purchasing Ledger and hardware wallets from official websites"
  },
  "agents": [
    {"name": "Ledger Website Complaints", "emoji": "🍩", "focus": "Reddit complaints about Ledger.com", "query": "Ledger website problems complaints shipping site:reddit.com"},
    {"name": "Hardware Wallet Purchase Issues", "emoji": "🛒", "focus": "Problems buying cold wallets", "query": "hardware wallet Ledger Trezor buying problems checkout"},
    {"name": "Ledger Shipping Nightmares", "emoji": "📦", "focus": "Delivery issues from Ledger", "query": "Ledger shipping delay lost package never arrived"},
    {"name": "Crypto Wallet Trust Issues", "emoji": "🔒", "focus": "Security concerns when buying", "query": "Ledger data breach security buying trust concerns"}
  ]
}

WRONG response (DO NOT DO THIS):
{
  "agents": [
    {"name": "Amazon Delivery Problems", ...},  ❌ WRONG - user didn't ask about Amazon!
    {"name": "General Ecommerce Issues", ...},  ❌ WRONG - too generic!
    {"name": "Walmart Shopping", ...}           ❌ WRONG - completely irrelevant!
  ]
}

## CLARIFYING QUESTIONS:
Generate 2-4 smart questions to better understand the user's research needs. Questions should be:
- SPECIFIC to the topic mentioned
- Help narrow down the scope
- Uncover hidden requirements

Examples of good questions for different topics:
- "Ledger ecommerce" → "Do you want to include competitors like Trezor or Coldcard?"
- "Banking app UX" → "Which specific app? (Revolut, N26, traditional banks)"
- "Tesla service" → "Which aspect? (repairs, wait times, customer support, parts availability)"
- "SaaS onboarding" → "B2B or B2C? Any specific tools in mind?"

## YOUR RESPONSE:
Respond in EXACT JSON format (no markdown). Remember: ONLY research what the user SPECIFICALLY asked about!

{
  "intent": {
    "domain": "...",
    "userType": "...",
    "problemFocus": "...",
    "keyEntities": ["MUST include terms from user's request"],
    "researchGoal": "..."
  },
  "agents": [
    {
      "name": "Name MUST include user's brand/product",
      "emoji": "🔍",
      "focus": "...",
      "query": "Query MUST include user's exact terms like ${potentialEntities[0] || 'the product'}"
    }
  ],
  "clarifyingQuestions": [
    {
      "id": "q1",
      "question": "Question specific to this topic to narrow scope",
      "placeholder": "Suggested answer format or examples",
      "required": true
    },
    {
      "id": "q2", 
      "question": "Another relevant question for this topic",
      "placeholder": "e.g., option1, option2",
      "required": false
    }
  ],
  "estimatedTime": "60-90 seconds",
  "estimatedSources": "40-80 sources"
}`;

  const result = await callGemini(apiKey, prompt, 2000);
  
  try {
    let cleanJson = result.trim();
    if (cleanJson.startsWith("```")) {
      cleanJson = cleanJson.replace(/```json?\n?/g, "").replace(/```/g, "");
    }
    return JSON.parse(cleanJson);
  } catch (e) {
    console.error("[Research Plan] Failed to parse:", e);
    throw new Error("Failed to generate research plan");
  }
}

export async function POST(req: NextRequest) {
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!geminiKey) {
    return NextResponse.json({ error: "Missing API key" }, { status: 500 });
  }

  try {
    const body: ResearchPlanRequest = await req.json();
    const { topic, context = "" } = body;

    if (!topic) {
      return NextResponse.json({ error: "Topic is required" }, { status: 400 });
    }

    console.log(`[Research Plan] Generating plan for: ${topic}`);
    const startTime = Date.now();

    const plan = await generateResearchPlan(geminiKey, topic, context);
    
    const planTime = Date.now() - startTime;
    console.log(`[Research Plan] Generated in ${planTime}ms`);

    return NextResponse.json({
      success: true,
      topic,
      ...plan,
      planTimeMs: planTime,
    });
  } catch (error) {
    console.error("[Research Plan] Error:", error);
    return NextResponse.json({ error: "Failed to generate plan" }, { status: 500 });
  }
}
