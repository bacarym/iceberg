import { NextRequest, NextResponse } from "next/server";
import {
  buildRefinePrompt,
  parseRefinedStoryJSON,
  type RefineAction,
  type RefineContext,
} from "@/lib/scoping-generator";
import type { BacklogStory } from "@/types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";

interface RequestBody {
  action: RefineAction;
  projectId: string;
  story: BacklogStory;
  context: RefineContext;
}

const VALID_ACTIONS: RefineAction[] = ["regenerate-ac", "split", "refine-title"];

async function callGemini(apiKey: string, prompt: string, strictHint: boolean): Promise<string> {
  const finalPrompt = strictHint
    ? `REPLY WITH ONLY VALID JSON AND NOTHING ELSE. NO PROSE. NO MARKDOWN FENCES.\n\n${prompt}`
    : prompt;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: finalPrompt }] }],
      generationConfig: {
        temperature: 0.6,
        maxOutputTokens: 1500,
        responseMimeType: "application/json",
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}: ${await res.text()}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
}

export async function POST(req: NextRequest | Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 });

    const body = (await req.json()) as Partial<RequestBody>;
    if (!body.action || !VALID_ACTIONS.includes(body.action)) {
      return NextResponse.json({ error: "Invalid or missing action" }, { status: 400 });
    }
    if (!body.projectId || !body.story || !body.context) {
      return NextResponse.json({ error: "Missing projectId, story, or context" }, { status: 400 });
    }

    const prompt = buildRefinePrompt(body.story, body.action, body.context);

    let stories = null as ReturnType<typeof parseRefinedStoryJSON>;
    try {
      const raw = await callGemini(apiKey, prompt, false);
      stories = parseRefinedStoryJSON(raw, body.action, body.story);
    } catch (err) {
      console.error("[/api/solution/scoping/refine] first attempt failed:", err);
    }
    if (!stories) {
      try {
        const raw = await callGemini(apiKey, prompt, true);
        stories = parseRefinedStoryJSON(raw, body.action, body.story);
      } catch (err) {
        console.error("[/api/solution/scoping/refine] retry failed:", err);
      }
    }

    if (!stories) {
      return NextResponse.json(
        { error: "Failed to refine story", hint: "Try again in a moment." },
        { status: 500 },
      );
    }

    return NextResponse.json({ stories });
  } catch (err) {
    console.error("[/api/solution/scoping/refine] unexpected:", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}
