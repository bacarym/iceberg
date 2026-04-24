import { NextRequest, NextResponse } from "next/server";
import { buildScopingPrompt, parseBacklogJSON } from "@/lib/scoping-generator";
import type { MvpFeature, ProductSpec, ResearchProblem } from "@/types";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";

interface RequestBody {
  projectId: string;
  projectName: string;
  productSpec: ProductSpec;
  mvpFeatures?: MvpFeature[];
  selectedProblem?: ResearchProblem;
}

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
        temperature: 0.5,
        maxOutputTokens: 4000,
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

function deriveMinimalFeatures(spec: ProductSpec): MvpFeature[] {
  return [
    { id: "derived-core-flow", title: "Core flow", priority: "P0", description: spec.coreMechanics.flow },
    { id: "derived-results", title: "Results display", priority: "P0", description: spec.resultsAndTrust.display },
    { id: "derived-tracking", title: "Tracking & measurement", priority: "P1", description: spec.measurement.keyMetrics },
  ];
}

export async function POST(req: NextRequest | Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "Missing GEMINI_API_KEY" }, { status: 500 });

    const body = (await req.json()) as Partial<RequestBody>;
    if (!body.projectId || !body.projectName || !body.productSpec) {
      return NextResponse.json({ error: "Missing projectId, projectName, or productSpec" }, { status: 400 });
    }

    const features =
      body.mvpFeatures && body.mvpFeatures.length > 0
        ? body.mvpFeatures
        : deriveMinimalFeatures(body.productSpec);

    const prompt = buildScopingPrompt({
      projectName: body.projectName,
      productSpec: body.productSpec,
      mvpFeatures: features,
      selectedProblem: body.selectedProblem,
    });

    let backlog = null as ReturnType<typeof parseBacklogJSON>;
    try {
      const raw = await callGemini(apiKey, prompt, false);
      backlog = parseBacklogJSON(raw, body.projectId);
    } catch (err) {
      console.error("[/api/solution/scoping] first attempt failed:", err);
    }
    if (!backlog) {
      try {
        const raw = await callGemini(apiKey, prompt, true);
        backlog = parseBacklogJSON(raw, body.projectId);
      } catch (err) {
        console.error("[/api/solution/scoping] retry failed:", err);
      }
    }

    if (!backlog) {
      return NextResponse.json(
        { error: "Failed to generate valid backlog", hint: "Try Regenerate in a moment." },
        { status: 500 },
      );
    }

    return NextResponse.json({ backlog });
  } catch (err) {
    console.error("[/api/solution/scoping] unexpected error:", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: "ok", endpoint: "solution-scoping-v1" });
}
