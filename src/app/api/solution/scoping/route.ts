import { NextRequest, NextResponse } from "next/server";
import { buildScopingPrompt, parseBacklogJSON } from "@/lib/scoping-generator";
import { parseRequestImages, screenshotContextNote } from "@/lib/chat-images";
import { ModelClientError, callModelJson } from "@/lib/llm/client";
import {
  DEFAULT_APP_MODEL_ID,
  isAppModelId,
  type AppModelId,
} from "@/lib/llm/models";
import type { MvpFeature, ProductSpec, ResearchProblem } from "@/types";

interface RequestBody {
  projectId: string;
  projectName: string;
  productSpec: ProductSpec;
  mvpFeatures?: MvpFeature[];
  selectedProblem?: ResearchProblem;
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

const ACCEPTANCE_CRITERION_SCHEMA = strictObject({
  given: { type: "string" },
  when: { type: "string" },
  then: { type: "string" },
});
const BACKLOG_SCHEMA = strictObject({
  stories: {
    type: "array",
    minItems: 5,
    maxItems: 15,
    items: strictObject({
      featureId: { type: ["string", "null"] },
      title: { type: "string" },
      description: { type: ["string", "null"] },
      acceptanceCriteria: {
        type: "array",
        minItems: 2,
        maxItems: 4,
        items: ACCEPTANCE_CRITERION_SCHEMA,
      },
      priority: { type: "string", enum: ["P0", "P1", "P2"] },
      estimate: {
        type: ["string", "null"],
        enum: ["XS", "S", "M", "L", "XL", null],
      },
    }),
  },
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseBacklogValue(value: unknown, projectId: string) {
  if (!isRecord(value)) return null;
  const raw = JSON.stringify(value.stories);
  return typeof raw === "string" ? parseBacklogJSON(raw, projectId) : null;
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
    const body = (await req.json()) as Partial<RequestBody>;
    const requestedModel = readRequestedModel(body.modelId);
    if (!requestedModel.ok) {
      return NextResponse.json(
        { error: "Unsupported model" },
        { status: 400 },
      );
    }
    if (!body.projectId || !body.projectName || !body.productSpec) {
      return NextResponse.json({ error: "Missing projectId, projectName, or productSpec" }, { status: 400 });
    }

    const parsedImages = parseRequestImages(body.images);
    if (!parsedImages.ok) {
      return NextResponse.json(
        { error: parsedImages.error },
        { status: 400 },
      );
    }

    const features =
      body.mvpFeatures && body.mvpFeatures.length > 0
        ? body.mvpFeatures
        : deriveMinimalFeatures(body.productSpec);

    const prompt = `${buildScopingPrompt({
      projectName: body.projectName,
      productSpec: body.productSpec,
      mvpFeatures: features,
      selectedProblem: body.selectedProblem,
    })}${screenshotContextNote(parsedImages.images.length)}`;

    const projectId = body.projectId;
    const value = await callModelJson({
      modelId: requestedModel.modelId,
      prompt,
      temperature: 0.5,
      schemaName: "solution_backlog",
      schema: BACKLOG_SCHEMA,
      images: parsedImages.images,
      validate: (candidate) =>
        parseBacklogValue(candidate, projectId) !== null,
    });
    const backlog = parseBacklogValue(value, projectId);
    if (!backlog) {
      throw new ModelClientError(
        "The selected model returned invalid structured output.",
        "invalid_output",
      );
    }

    return NextResponse.json({ backlog });
  } catch (err) {
    if (err instanceof ModelClientError) {
      const status = err.code === "configuration" ? 503 : 502;
      if (err.code === "invalid_output") {
        return NextResponse.json(
          {
            error: "Failed to generate valid backlog",
            hint: "Try Regenerate in a moment.",
          },
          { status },
        );
      }
      return NextResponse.json({ error: err.message }, { status });
    }
    console.error("[/api/solution/scoping] unexpected error:", err);
    return NextResponse.json(
      { error: "Unexpected error" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ status: "ok", endpoint: "solution-scoping-v1" });
}
