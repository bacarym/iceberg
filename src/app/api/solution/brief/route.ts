import { NextRequest, NextResponse } from "next/server";
import {
  buildBriefPrompt,
  parseBriefJSON,
  serializeBriefToMarkdown,
  type BuildBriefPromptInput,
} from "@/lib/brief-generator";
import { parseRequestImages, screenshotContextNote } from "@/lib/chat-images";
import { ModelClientError, callModelJson } from "@/lib/llm/client";
import {
  DEFAULT_APP_MODEL_ID,
  isAppModelId,
  type AppModelId,
} from "@/lib/llm/models";
import type { ProductSpec, ResearchProblem, ResearchReport } from "@/types";

interface RequestBody {
  projectId: string;
  projectName: string;
  productSpec: ProductSpec;
  selectedProblem?: ResearchProblem;
  researchReport?: ResearchReport;
  modelId?: unknown;
  images?: unknown;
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
const STRING_ARRAY_SCHEMA = {
  type: "array",
  items: { type: "string" },
};
const BUILD_BRIEF_SCHEMA = strictObject({
  executiveSummary: { type: "string" },
  personas: {
    type: "array",
    items: strictObject({
      name: { type: "string" },
      description: { type: "string" },
      quote: NULLABLE_STRING_SCHEMA,
      painPoints: STRING_ARRAY_SCHEMA,
      goals: STRING_ARRAY_SCHEMA,
    }),
  },
  problemEvidence: strictObject({
    problem: { type: "string" },
    intensity: { type: "number", minimum: 1, maximum: 10 },
    mentions: { type: "number", minimum: 0 },
    quote: NULLABLE_STRING_SCHEMA,
    sources: { type: "number", minimum: 0 },
  }),
  solutionOverview: { type: "string" },
  mvpFeatures: {
    type: "array",
    minItems: 4,
    maxItems: 8,
    items: strictObject({
      id: { type: "string" },
      title: { type: "string" },
      priority: { type: "string", enum: ["P0", "P1", "P2"] },
      description: { type: "string" },
    }),
  },
  userFlows: {
    type: "array",
    items: strictObject({
      name: { type: "string" },
      steps: STRING_ARRAY_SCHEMA,
    }),
  },
  techStack: strictObject({
    frontend: { type: "string" },
    backend: { type: "string" },
    database: { type: "string" },
    hosting: { type: "string" },
    thirdPartyApis: STRING_ARRAY_SCHEMA,
    reasoning: { type: "string" },
  }),
});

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

function parseBriefValue(value: unknown, projectId: string) {
  const raw = JSON.stringify(value);
  return typeof raw === "string" ? parseBriefJSON(raw, projectId) : null;
}

export async function POST(req: NextRequest | Request): Promise<Response> {
  try {
    const body = (await req.json()) as Partial<RequestBody>;
    const requestedModel = readRequestedModel(body.modelId);
    if (!requestedModel.ok) {
      return NextResponse.json(
        { error: "Unsupported model" },
        { status: 400 },
      );
    }

    if (!body.projectId || !body.projectName || !body.productSpec) {
      return NextResponse.json(
        { error: "Missing projectId, projectName, or productSpec" },
        { status: 400 },
      );
    }

    const parsedImages = parseRequestImages(body.images);
    if (!parsedImages.ok) {
      return NextResponse.json(
        { error: parsedImages.error },
        { status: 400 },
      );
    }

    const promptInput: BuildBriefPromptInput = {
      projectName: body.projectName,
      productSpec: body.productSpec,
      selectedProblem: body.selectedProblem,
      researchReport: body.researchReport,
    };
    const prompt = `${buildBriefPrompt(promptInput)}${screenshotContextNote(parsedImages.images.length)}`;

    const projectId = body.projectId;
    const value = await callModelJson({
      modelId: requestedModel.modelId,
      prompt,
      temperature: 0.4,
      schemaName: "build_brief",
      schema: BUILD_BRIEF_SCHEMA,
      images: parsedImages.images,
      validate: (candidate) =>
        parseBriefValue(candidate, projectId) !== null,
    });
    const brief = parseBriefValue(value, projectId);
    if (!brief) {
      throw new ModelClientError(
        "The selected model returned invalid structured output.",
        "invalid_output",
      );
    }

    brief.markdown = serializeBriefToMarkdown(brief, body.projectName);

    return NextResponse.json({ brief });
  } catch (err) {
    if (err instanceof ModelClientError) {
      const status = err.code === "configuration" ? 503 : 502;
      if (err.code === "invalid_output") {
        return NextResponse.json(
          {
            error: "Failed to generate valid brief",
            hint: "Try Regenerate in a moment.",
          },
          { status },
        );
      }
      return NextResponse.json({ error: err.message }, { status });
    }
    console.error("[/api/solution/brief] unexpected error:", err);
    return NextResponse.json(
      { error: "Unexpected error" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: "ok", endpoint: "solution-brief-v1" });
}
