import { NextRequest, NextResponse } from "next/server";
import { generatePlan } from "@/lib/research/planner";
import { writeRun } from "@/lib/research/run-store";
import { maybeCleanup } from "@/lib/research/cleanup-scheduler";

interface Body {
  projectId: string;
  topic: string;
  context?: string;
  mode?: "quick" | "deep";
}

export async function POST(req: NextRequest) {
  void maybeCleanup();
  try {
    const body = (await req.json()) as Body;
    if (!body.projectId || !body.topic) {
      return NextResponse.json(
        { error: "Missing projectId or topic" },
        { status: 400 },
      );
    }

    const run = await generatePlan({
      projectId: body.projectId,
      topic: body.topic,
      context: body.context,
      mode: body.mode ?? "deep",
    });

    await writeRun(run);

    return NextResponse.json({ run });
  } catch (err) {
    console.error("/api/research/plan error", err);
    return NextResponse.json(
      { error: "Unexpected error", detail: (err as Error).message },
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
