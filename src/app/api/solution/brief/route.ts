import { NextRequest, NextResponse } from "next/server";
import {
  buildBriefPrompt,
  parseBriefJSON,
  serializeBriefToMarkdown,
  type BuildBriefPromptInput,
} from "@/lib/brief-generator";
import { callGemini } from "@/lib/gemini-client";
import type { Brief, ProductSpec, ResearchProblem, ResearchReport } from "@/types";

interface RequestBody {
  projectId: string;
  projectName: string;
  productSpec: ProductSpec;
  selectedProblem?: ResearchProblem;
  researchReport?: ResearchReport;
}

export async function POST(req: NextRequest | Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 });
    }

    const body = (await req.json()) as Partial<RequestBody>;
    if (!body.projectId || !body.projectName || !body.productSpec) {
      return NextResponse.json(
        { error: "Missing projectId, projectName, or productSpec" },
        { status: 400 },
      );
    }

    const promptInput: BuildBriefPromptInput = {
      projectName: body.projectName,
      productSpec: body.productSpec,
      selectedProblem: body.selectedProblem,
      researchReport: body.researchReport,
    };
    const prompt = buildBriefPrompt(promptInput);

    let raw = "";
    let brief: Brief | null = null;
    try {
      raw = await callGemini({
        apiKey,
        prompt,
        temperature: 0.4,
        maxOutputTokens: 4000,
      });
      brief = parseBriefJSON(raw, body.projectId);
    } catch (err) {
      console.error("[/api/solution/brief] Gemini call failed on first attempt:", err);
    }

    if (!brief) {
      try {
        raw = await callGemini({
          apiKey,
          prompt,
          strictHint: true,
          temperature: 0.4,
          maxOutputTokens: 4000,
        });
        brief = parseBriefJSON(raw, body.projectId);
      } catch (err) {
        console.error("[/api/solution/brief] retry also failed:", err);
      }
    }

    if (!brief) {
      return NextResponse.json(
        { error: "Failed to generate valid brief", hint: "Try Regenerate in a moment." },
        { status: 500 },
      );
    }

    brief.markdown = serializeBriefToMarkdown(brief, body.projectName);

    return NextResponse.json({ brief });
  } catch (err) {
    console.error("[/api/solution/brief] unexpected error:", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: "ok", endpoint: "solution-brief-v1" });
}
