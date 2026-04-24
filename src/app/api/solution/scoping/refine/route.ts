import { NextRequest, NextResponse } from "next/server";
import {
  buildRefinePrompt,
  parseRefinedStoryJSON,
  type RefineAction,
  type RefineContext,
} from "@/lib/scoping-generator";
import { callGemini } from "@/lib/gemini-client";
import type { BacklogStory } from "@/types";

interface RequestBody {
  action: RefineAction;
  projectId: string;
  story: BacklogStory;
  context: RefineContext;
}

const VALID_ACTIONS: RefineAction[] = ["regenerate-ac", "split", "refine-title"];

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
      const raw = await callGemini({
        apiKey,
        prompt,
        temperature: 0.6,
        maxOutputTokens: 1500,
      });
      stories = parseRefinedStoryJSON(raw, body.action, body.story);
    } catch (err) {
      console.error("[/api/solution/scoping/refine] first attempt failed:", err);
    }
    if (!stories) {
      try {
        const raw = await callGemini({
          apiKey,
          prompt,
          strictHint: true,
          temperature: 0.6,
          maxOutputTokens: 1500,
        });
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
