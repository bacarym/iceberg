import { NextRequest, NextResponse } from "next/server";
import {
  buildRefinePrompt,
  parseRefinedStoryJSON,
  type RefineAction,
  type RefineContext,
} from "@/lib/scoping-generator";
import { parseRequestImages, screenshotContextNote } from "@/lib/chat-images";
import { ModelClientError, callModelJson } from "@/lib/llm/client";
import {
  DEFAULT_APP_MODEL_ID,
  isAppModelId,
  type AppModelId,
} from "@/lib/llm/models";
import type { BacklogStory, ProductSpec } from "@/types";

interface RequestBody {
  action: RefineAction;
  projectId: string;
  story: BacklogStory;
  context: RefineContext;
  modelId?: unknown;
  images?: unknown;
}

const VALID_ACTIONS: RefineAction[] = ["regenerate-ac", "split", "refine-title"];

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
const REGENERATE_AC_SCHEMA = strictObject({
  title: { type: "string" },
  priority: { type: "string", enum: ["P0", "P1", "P2"] },
  acceptanceCriteria: {
    type: "array",
    minItems: 2,
    maxItems: 4,
    items: ACCEPTANCE_CRITERION_SCHEMA,
  },
});
const SPLIT_STORY_SCHEMA = strictObject({
  stories: {
    type: "array",
    minItems: 2,
    maxItems: 2,
    items: strictObject({
      title: { type: "string" },
      priority: { type: "string", enum: ["P0", "P1", "P2"] },
      acceptanceCriteria: {
        type: "array",
        minItems: 2,
        maxItems: 4,
        items: ACCEPTANCE_CRITERION_SCHEMA,
      },
    }),
  },
});
const REFINE_TITLE_SCHEMA = strictObject({
  title: { type: "string" },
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

function getRefineSchema(action: RefineAction) {
  if (action === "regenerate-ac") {
    return {
      schemaName: "refined_acceptance_criteria",
      schema: REGENERATE_AC_SCHEMA,
    };
  }
  if (action === "split") {
    return {
      schemaName: "split_backlog_story",
      schema: SPLIT_STORY_SCHEMA,
    };
  }
  return {
    schemaName: "refined_story_title",
    schema: REFINE_TITLE_SCHEMA,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasStringFields(value: unknown, fields: string[]): boolean {
  return (
    isRecord(value) &&
    fields.every(
      (field) =>
        typeof value[field] === "string" &&
        (value[field] as string).trim().length > 0,
    )
  );
}

function isProductSpec(value: unknown): value is ProductSpec {
  if (!isRecord(value)) return false;
  return (
    hasStringFields(value.strategy, [
      "customer",
      "problem",
      "businessModel",
      "successMetric",
    ]) &&
    hasStringFields(value.userExperience, [
      "trigger",
      "format",
      "tracking",
    ]) &&
    hasStringFields(value.coreMechanics, ["flow", "logic", "inputs"]) &&
    hasStringFields(value.resultsAndTrust, [
      "display",
      "trustElements",
      "alternatives",
      "cta",
    ]) &&
    hasStringFields(value.measurement, [
      "keyMetrics",
      "attribution",
      "roiProof",
    ])
  );
}

function parseRefinedValue(
  value: unknown,
  action: RefineAction,
  original: BacklogStory,
) {
  const parsedValue =
    action === "split" && isRecord(value) ? value.stories : value;
  const raw = JSON.stringify(parsedValue);
  return typeof raw === "string"
    ? parseRefinedStoryJSON(raw, action, original)
    : null;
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
    if (!body.action || !VALID_ACTIONS.includes(body.action)) {
      return NextResponse.json({ error: "Invalid or missing action" }, { status: 400 });
    }
    if (!body.projectId || !body.story || !body.context) {
      return NextResponse.json({ error: "Missing projectId, story, or context" }, { status: 400 });
    }
    if (!isProductSpec(body.context.productSpec)) {
      return NextResponse.json(
        { error: "Missing or invalid productSpec context" },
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

    const prompt = `${buildRefinePrompt(body.story, body.action, body.context)}${screenshotContextNote(parsedImages.images.length)}`;
    const { schemaName, schema } = getRefineSchema(body.action);
    const action = body.action;
    const story = body.story;
    const value = await callModelJson({
      modelId: requestedModel.modelId,
      prompt,
      temperature: 0.6,
      schemaName,
      schema,
      images: parsedImages.images,
      validate: (candidate) =>
        parseRefinedValue(candidate, action, story) !== null,
    });
    const stories = parseRefinedValue(value, action, story);
    if (!stories) {
      throw new ModelClientError(
        "The selected model returned invalid structured output.",
        "invalid_output",
      );
    }

    return NextResponse.json({ stories });
  } catch (err) {
    if (err instanceof ModelClientError) {
      const status = err.code === "configuration" ? 503 : 502;
      if (err.code === "invalid_output") {
        return NextResponse.json(
          {
            error: "Failed to refine story",
            hint: "Try again in a moment.",
          },
          { status },
        );
      }
      return NextResponse.json({ error: err.message }, { status });
    }
    console.error("[/api/solution/scoping/refine] unexpected:", err);
    return NextResponse.json(
      { error: "Unexpected error" },
      { status: 500 },
    );
  }
}
