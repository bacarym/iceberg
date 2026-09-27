import { NextRequest, NextResponse } from "next/server";
import { generatePlan } from "@/lib/research/planner";
import { writeRun } from "@/lib/research/run-store";
import { maybeCleanup } from "@/lib/research/cleanup-scheduler";
import {
  isAppModelId,
  resolveAppModelIdStrict,
} from "@/lib/llm/models";
import { ResearchModelError } from "@/lib/research/research-llm-client";
import { parseRequestImages } from "@/lib/chat-images";
import {
  isNonEmptyString,
  isRecord,
  isResearchMode,
  getSourceSelectionValidationError,
} from "@/lib/research/validation";
import type { SourceId } from "@/types";

export async function POST(req: NextRequest) {
  void maybeCleanup();
  try {
    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!isRecord(parsed)) {
        return NextResponse.json(
          { error: "Request body must be an object." },
          { status: 400 },
        );
      }
      body = parsed;
    } catch {
      return NextResponse.json(
        { error: "Request body must be valid JSON." },
        { status: 400 },
      );
    }
    if (!isNonEmptyString(body.projectId) || !isNonEmptyString(body.topic)) {
      return NextResponse.json(
        { error: "projectId and topic must be non-empty strings." },
        { status: 400 },
      );
    }
    if (body.context !== undefined && typeof body.context !== "string") {
      return NextResponse.json(
        { error: "context must be a string." },
        { status: 400 },
      );
    }
    if (body.mode !== undefined && !isResearchMode(body.mode)) {
      return NextResponse.json(
        { error: "Unsupported research mode." },
        { status: 400 },
      );
    }
    if (body.modelId !== undefined && !isAppModelId(body.modelId)) {
      return NextResponse.json(
        { error: "Unsupported research model" },
        { status: 400 },
      );
    }
    const mode = body.mode ?? "deep";
    const selectionError = getSourceSelectionValidationError(
      body.allowedSources,
      body.allowWebFallback,
      mode,
    );
    if (selectionError) {
      return NextResponse.json({ error: selectionError }, { status: 400 });
    }
    const modelId = resolveAppModelIdStrict(body.modelId);
    const parsedImages = parseRequestImages(body.images);
    if (!parsedImages.ok) {
      return NextResponse.json(
        { error: parsedImages.error },
        { status: 400 },
      );
    }

    const run = await generatePlan({
      projectId: body.projectId,
      topic: body.topic,
      context: body.context as string | undefined,
      mode,
      allowedSources: body.allowedSources as SourceId[] | undefined,
      allowWebFallback:
        (body.allowWebFallback as boolean | undefined) ??
        (body.allowedSources === undefined ? undefined : false),
      modelId,
      images: parsedImages.images,
    });

    await writeRun(run);

    return NextResponse.json({ run });
  } catch (err) {
    if (err instanceof ResearchModelError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.code === "configuration" ? 503 : 502 },
      );
    }
    console.error("/api/research/plan error", err);
    return NextResponse.json(
      { error: "Unexpected error" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    status: "ok",
    endpoint: "research-v2-plan",
  });
}
